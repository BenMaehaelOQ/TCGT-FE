# Deployment Guide

## Prerequisites

- [Foundry](https://getfoundry.sh/) installed
- Node.js 20+ and Python 3, for the frontends and card metadata
- Wallet with ETH for gas (mainnet/testnet)
- RPC endpoint (Alchemy, Infura, or local node)

## Local Development (Anvil)

### Quick Start

```bash
bash launch-dev.sh
```

This script:
1. Runs `forge test`
2. Stops processes left from its own previous run
3. Starts Anvil on `127.0.0.1:8545` (chain ID 31337)
4. Deploys the Option B contracts (`script/LocalDeploy.s.sol`)
5. Writes deployed addresses into `frontend/src/contracts.ts` and `../cog-works/src/contracts/erc1142.ts`
6. Generates metadata and mints all cards from `../cog-works/public/data/cardData.json`
7. Builds and serves the internal frontend (:5173) and cog-works (:5174)

### Manual Local Deployment

```bash
# Terminal 1: Start Anvil
anvil

# Terminal 2: Deploy
forge script script/LocalDeploy.s.sol --tc LocalDeployScript --rpc-url http://127.0.0.1:8545 --broadcast
```

**Deployed addresses** are printed to console and saved to:
```
broadcast/LocalDeploy.s.sol/31337/run-latest.json
```

### Verification

Test deployment with Foundry's cast:

```bash
# Get the WAVES address from the deployment output
export WAVES_ADDR=0xYOUR_WAVES_ADDRESS

# Check total supply (should be 0 initially)
cast call $WAVES_ADDR "totalSupply()" --rpc-url http://localhost:8545
```

## Testnet Deployment (Sepolia)

> **Status:** there is no Sepolia deploy script in `script/`. The only testnet script is `legacy/SepoliaDeploy.s.sol`, which belongs to the older BidFactory/BidToken design and does **not** deploy the current Option B contracts. Before a testnet deployment, adapt `script/Deploy.s.sol` (it reads `WETH_ADDRESS` and `PROTOCOL_ADDRESS` from the environment and broadcasts with the signer configured for `forge script`).

### 1. Setup Environment

Create a `.env` file (never commit it; `.env` is git-ignored):

```bash
# .env
SEPOLIA_RPC_URL=https://sepolia.infura.io/v3/YOUR_KEY
WETH_ADDRESS=0xSEPOLIA_WETH_ADDRESS
PROTOCOL_ADDRESS=0xYOUR_PROTOCOL_TREASURY
ETHERSCAN_API_KEY=YOUR_ETHERSCAN_KEY
```

Prefer `cast wallet` keystores or `--account` over putting a raw private key in `.env` or on the command line.

### 2. Fund Your Address

Get Sepolia ETH from a faucet, for example:
- https://sepoliafaucet.com/
- https://www.infura.io/faucet/sepolia

### 3. Deploy (after adapting the script)

```bash
forge script script/Deploy.s.sol \
  --rpc-url $SEPOLIA_RPC_URL \
  --broadcast \
  --verify \
  --etherscan-api-key $ETHERSCAN_API_KEY
```

All contracts are well under the 24 KB EIP-170 limit (see `forge build --sizes`), so no code-size override is needed on testnets.

### 4. Verify Contracts

If `--verify` fails during deployment, verify manually:

```bash
forge verify-contract \
  --chain sepolia \
  --compiler-version v0.8.20 \
  --num-of-optimizations 200 \
  0xYOUR_CONTRACT_ADDRESS \
  src/WhirlpoolRouter.sol:WhirlpoolRouter \
  --constructor-args $(cast abi-encode "constructor(address,address,address,address,address,address,address)" $WAVES $BIDNFT $SURFSWAP $CARD_STAKING $GLOBAL_REWARDS $WETH $PROTOCOL) \
  --etherscan-api-key $ETHERSCAN_API_KEY
```

### 5. Test Deployment

```bash
export ROUTER=0xYOUR_ROUTER_ADDRESS

# Create card (0.05 ETH)
cast send $ROUTER \
  "createCard(string,string,string)" \
  "TestCard" \
  "TEST" \
  "ipfs://QmTest" \
  --value 0.05ether \
  --rpc-url $SEPOLIA_RPC_URL

cast call $ROUTER "totalCards()" --rpc-url $SEPOLIA_RPC_URL
# Should return: 1

# The first card seeds the WETH pool with 500 real WAVES
cast call $SURFSWAP "isWethPoolSeeded()(bool)" --rpc-url $SEPOLIA_RPC_URL
```

## Mainnet Deployment

⚠️ **DANGER ZONE**: Contracts are immutable. No undo.

### Pre-Deployment Checklist

- [ ] All tests pass (`forge test`)
- [ ] Contract sizes under 24KB (`forge build --sizes`)
- [ ] Audited by reputable firm
- [ ] Bug bounty program launched
- [ ] Multisig ready for protocol address
- [ ] Sufficient ETH for deployment (~0.5 ETH)
- [ ] Deployer address has no prior nonce (for clean prediction)
- [ ] Etherscan API key ready for verification

### Deployment Steps

1. **Setup Production .env**

```bash
# .env.mainnet
MAINNET_RPC_URL=https://mainnet.infura.io/v3/YOUR_KEY
WETH_ADDRESS=0xMAINNET_WETH_ADDRESS
PROTOCOL_ADDRESS=0xYOUR_MULTISIG_OR_DAO
ETHERSCAN_API_KEY=YOUR_KEY
```

> **Note:** `script/Deploy.s.sol` is the network deploy script for the Option B system. There is no separate `MainnetDeploy.s.sol`. Review it before use, and supply the signing key through a `cast wallet` keystore, a hardware wallet, or `--account` rather than a command-line private key.

2. **Dry Run**

```bash
forge script script/Deploy.s.sol \
  --rpc-url $MAINNET_RPC_URL \
  --slow \
  -vvvv
```

Review the output carefully. Check:
- Gas estimates
- Predicted addresses
- Constructor arguments

3. **Deploy**

```bash
forge script script/Deploy.s.sol \
  --rpc-url $MAINNET_RPC_URL \
  --broadcast \
  --verify \
  --etherscan-api-key $ETHERSCAN_API_KEY \
  --slow \
  -vvvv
```

**Flags**:
- `--slow`: 3s delay between transactions (prevents nonce issues)
- `-vvvv`: Max verbosity
- `--broadcast`: Actually send transactions (remove for simulation)

4. **Save Addresses**

```bash
# Extract from broadcast/Deploy.s.sol/1/run-latest.json
export WAVES_MAINNET=0x...
export ROUTER_MAINNET=0x...
export SURFSWAP_MAINNET=0x...
export CARD_STAKING_MAINNET=0x...
export WETH_POOL_MAINNET=0x...
export GLOBAL_REWARDS_MAINNET=0x...
export BIDNFT_MAINNET=0x...

# Save to file
echo "WAVES=$WAVES_MAINNET" >> deployed-mainnet.txt
# ... repeat for all contracts
```

5. **Verify All Contracts**

```bash
forge verify-contract --chain mainnet ... # (see Sepolia example)
```

6. **Post-Deployment Verification**

```bash
# Check contract code matches
forge verify-check --chain mainnet 0xYOUR_ADDRESS

# Create test card (0.05 ETH + gas)
cast send $ROUTER_MAINNET "createCard(string,string,string)" \
  "Genesis" "GEN" "ipfs://..." \
  --value 0.05ether \
  --private-key $TEST_USER_KEY \
  --rpc-url $MAINNET_RPC_URL

# Verify card created
cast call $ROUTER_MAINNET "totalCards()" --rpc-url $MAINNET_RPC_URL
# Should return: 1
```

## Address Prediction Pattern

Whirlpool uses CREATE opcode address prediction to solve circular dependencies.

### How It Works

```solidity
// script/Deploy.s.sol / script/LocalDeploy.s.sol (Option B)
// Deploy order: WAVES(0), GlobalRewards(1), SurfSwap(2), CardStaking(3),
//               WethPool(4), BidNFT(5), Router(6)   [LocalDeploy deploys MockWETH first]
uint256 nonce = vm.getNonce(deployer);
address predictedGlobalRewards = vm.computeCreateAddress(deployer, nonce + 1);
address predictedSurfSwap      = vm.computeCreateAddress(deployer, nonce + 2);
address predictedCardStaking   = vm.computeCreateAddress(deployer, nonce + 3);
address predictedWethPool      = vm.computeCreateAddress(deployer, nonce + 4);
address predictedRouter        = vm.computeCreateAddress(deployer, nonce + 6);
```

### Why This Pattern?

**Problem**: Router needs WAVES address, WAVES needs Router address → circular dependency.

**Solution**: Predict Router's address before deploying it, use predicted address in WAVES constructor.

**Requirement**: Deploy sequence must be **exactly** as predicted. Any extra transaction breaks it.

### Risks

1. **Nonce mismatch**: If deployer sends any transaction between prediction and deployment, addresses shift.
2. **Out-of-gas**: If one deployment fails midway, nonce is consumed but contract not deployed.
3. **CREATE2 alternative**: Could use CREATE2 for deterministic addresses (no nonce dependency), but adds complexity.

**Mitigation**: Use fresh deployer address with known starting nonce (usually 0).

## Post-Deployment Setup

### 1. Configure the Frontend

The paired frontend is `cog-works` (sibling folder `../cog-works/`). Contract addresses live in `cog-works/src/contracts/erc1142.ts`; `frontend/src/contracts.ts` holds the same set for the internal frontend. `launch-dev.sh` rewrites the local Anvil addresses automatically.

```bash
cd ../cog-works
npm install
npm run build      # static output in dist/
```

Update the address constants in `src/contracts/erc1142.ts` to the deployed addresses, then host `dist/` on any static host (Vercel, Netlify, IPFS, ...). Note that the dev-only `/api/mint-card` endpoint exists only while the Vite dev server runs, and the app currently talks to local Anvil (chain 31337) only.

### 2. Create Initial Cards

Create cards by calling `createCard(name, symbol, tokenURI)` on the router (0.05 ETH each). For local development, `scripts/mint-all-cards.sh <ROUTER_ADDRESS>` mints every card in `../cog-works/public/data/cardData.json`.

### 3. Monitor

Set up monitoring:
- Block explorer (Etherscan)
- TVL tracking
- Fee distribution analytics
- Gas costs

### 4. Announce

- Tweet contract addresses
- Update README with mainnet addresses
- Update docs site
- Post on forums (Discord, Reddit, etc.)

## Upgrading / Migration

**You can't.** Contracts are immutable.

If bugs are found:
1. Deploy new version of entire system
2. Announce migration plan
3. Users must manually move funds
4. Old system continues operating (or drains naturally)

This is **intentional** for trustlessness.

## Gas Optimization for Deployment

### Current Gas Costs (Sepolia)

| Contract | Gas | ETH @ 50 gwei |
|----------|-----|---------------|
| WAVES | ~500K | 0.025 ETH |
| SurfSwap | ~3.5M | 0.175 ETH |
| CardStaking + WethPool + GlobalRewards | (re-measure) | — |
| BidNFT | ~1.2M | 0.060 ETH |
| WhirlpoolRouter | ~3.8M | 0.190 ETH |
| **Total** | ~13.2M | **0.66 ETH** |

At mainnet gas prices (100 gwei), expect **1.32 ETH** (~$2,640 @ $2K/ETH).

### Size Optimization

If contract exceeds 24KB:

1. **Enable optimizer** (already done):
   ```toml
   [profile.default]
   optimizer = true
   optimizer_runs = 200
   ```

2. **Increase optimizer_runs** (trades deployment cost for runtime cost):
   ```toml
   optimizer_runs = 1000  # More expensive deploy, cheaper execution
   ```

3. **Use --code-size-limit** (local only):
   ```toml
   code_size_limit = 30000
   ```

4. **Refactor large contracts**:
   - Extract view functions to libraries
   - Remove error strings
   - Combine small functions

See [REVIEW.md](REVIEW.md) for current size issues.

## Troubleshooting

### "Contract code size exceeds 24576 bytes"

**Cause**: a contract exceeds the 24,576-byte limit (not currently the case for any contract here).

**Fix**: Refactor or use yul optimizations (see REVIEW.md).

### "Nonce too low"

**Cause**: Deployer sent transaction between prediction and deployment.

**Fix**: Use fresh address or recalculate predictions.

### "Failed to verify contract"

**Cause**: Constructor args mismatch or bytecode mismatch.

**Fix**:
```bash
# Get exact constructor args from deployment transaction
cast tx $TX_HASH --rpc-url $RPC_URL

# Manually verify with exact args
forge verify-contract ... --constructor-args $(cast abi-encode "...")
```

### "Out of gas"

**Cause**: Gas limit too low or contract too large.

**Fix**: Increase gas limit in script:
```solidity
vm.broadcast{gas: 10_000_000}();
```

## Next Steps

After deployment:
1. Read [ARCHITECTURE.md](ARCHITECTURE.md) to understand the system
2. Read [MECHANICS.md](MECHANICS.md) for math details
3. Read [REVIEW.md](REVIEW.md) for known issues
4. Monitor the system and gather feedback
5. (Optional) Deploy improved V2 after learning from V1

---

**Remember**: Deployment is permanent. Triple-check everything.
