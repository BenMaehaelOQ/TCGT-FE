# Whirlpool AMM — ERC-1142 Bid-to-Own NFT System

⚠️ **UNDER REVIEW** — This project is currently under review. See [REVIEW.md](docs/REVIEW.md) for items requiring attention.

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![Forge Tests](https://img.shields.io/badge/tests-51%2F51%20passing-brightgreen)]()
[![Solidity](https://img.shields.io/badge/solidity-0.8.20-blue)]()

## Overview

Whirlpool is a custom AMM where **NFT ownership = biggest LP staker**. Staked tokens are tradeable (deposited as single-sided LP into the AMM), creating active defense dynamics where swaps erode your ownership position, forcing you to re-buy to maintain control.

### Key Innovation

Unlike traditional NFT ownership systems, Whirlpool makes ownership **liquid and dynamic**:

- **Stake to Own**: The address with the most LP shares owns the NFT
- **Active Defense**: Swaps reduce your effective token count, eroding your ownership position
- **Tradeable Staked Tokens**: Your staked tokens remain in the AMM pool and are traded against
- **Economic Warfare**: Maintaining ownership requires continuous market participation

## Architecture

The current deployment ("Option B") splits staking into three contracts: **GlobalRewards**, **CardStaking**, and **WethPool**. `WhirlpoolStaking.sol` is the earlier monolithic staking contract. It is still in `src/` and still compiles, but the deploy scripts do not deploy it.

```
┌─────────────────────────────────────────────────────────────┐
│                    WhirlpoolRouter.sol                      │
│              (Card Creation Orchestrator)                   │
│                                                             │
│  • Deploys CardToken (10M supply)                          │
│  • Mints 2000 WAVES (500→AMM, 1500→minter)                │
│  • Seeds the WETH pool with 500 real WAVES on first card   │
│  • Distributes: 75% AMM, 20% auto-staked, 5% protocol     │
│  • Mints BidNFT                                             │
└─────────────────────────────────────────────────────────────┘
          ↓                    ↓                    ↓
┌──────────────────┐  ┌──────────────────┐  ┌──────────────────┐
│  SurfSwap.sol    │←─│ CardStaking.sol  │  │   WethPool.sol   │
│  (AMM Engine)    │  │ Card LP staking  │  │ WETH LP staking  │
│                  │←─│ Ownership track. │  │ 1.5x boost       │
│ Constant product │  └────────┬─────────┘  └────────┬─────────┘
│ x * y = k        │           │   weight updates    │
│ Multi-route swaps│           ↓                     ↓
│ 0.3% fees        │  ┌──────────────────────────────────────┐
│ stakedCards      │  │        GlobalRewards.sol             │
│ tracking         │  │  Global weight registry + ETH mint   │
└──────────────────┘  │  fee distribution hub                │
         ↑            └──────────────────────────────────────┘
┌──────────────────────┐
│     BidNFT.sol       │  ownerOf() → CardStaking.ownerOfCard()
│ (Dynamic Ownership)  │
└──────────────────────┘

Supporting Tokens:
├─ WAVES.sol      — Hub token (10M max supply)
├─ CardToken.sol  — Per-card ERC-20 (10M each)
└─ WETH           — External (MockWETH on local Anvil)
```

Paired frontend: [../cog-works/](../cog-works/README.md), the sibling folder in the combined workspace. It includes the card-editor components (formerly under `marketplace/src/components/editor/`) in `cog-works/src/marketplace/editor/`.

## Key Mechanics

### Card Creation

When you create a card (cost: **0.05 ETH**):

1. **CardToken deployed**: 10,000,000 tokens minted
2. **WAVES minted**: 2,000 WAVES created
   - 500 WAVES (25%) → AMM pool
   - 1,500 WAVES (75%) → You (the minter)
3. **Token distribution**:
   - 7,500,000 (75%) → AMM pool
   - 2,000,000 (20%) → Auto-staked for you
   - 500,000 (5%) → Protocol treasury
4. **You become owner**: Auto-staked tokens give you majority LP shares
5. **NFT minted**: BidNFT dynamic ownership linked to your stake

### Trading

All swaps route through **WAVES** as the hub token:

| Route | Path | Fee |
|-------|------|-----|
| CARD ↔ CARD | CARD → WAVES → CARD | 0.3% × 2 |
| CARD ↔ WAVES | Direct | 0.3% |
| CARD ↔ WETH | CARD → WAVES → WETH | 0.3% × 2 |
| WAVES ↔ WETH | Direct | 0.3% |

### LP Staking (Ownership System)

**Staking = Single-sided liquidity provision**

When you stake card tokens:

1. Tokens deposited into AMM pool as single-sided LP
2. You receive **LP shares** (first staker: 1:1, subsequent: proportional)
3. Your tokens remain in the pool and are **tradeable by everyone**
4. Swaps reduce the `stakedCards` portion, eroding your effective balance
5. **Biggest shareholder** = NFT owner

**Effective Balance Formula**:
```solidity
effectiveBalance = (userShares * stakedCards) / totalShares
```

Where `stakedCards` decreases when people buy from the pool.

### Active Defense

You must **actively defend** your ownership:

1. Bob buys 1M card tokens → Pool's staked reserve shrinks
2. Your shares stay the same, but effective balance drops
3. Your ownership percentage decreases
4. If another staker surpasses you → **NFT ownership transfers**

### SwapStake (Atomic Position Swap)

Move your staked position from one card to another in a single transaction:

- **No unstake/re-stake needed** — atomic CARD_A → WAVES → CARD_B via reserve math
- **No token transfers** — pure accounting changes in SurfSwap reserves
- **Lower gas** — ~280K gas vs ~580K for separate unstake + swap + stake
- **0.6% fee** — double hop through WAVES (0.3% × 2)
- **Ownership updates** — both source and destination cards checked for ownership change

```solidity
cardStaking.swapStake(fromCardId, toCardId, sharesToSwap);
```

### WETH Staking

Stake WETH to earn **1.5x boosted rewards**:

- Provides exit liquidity (WAVES ↔ WETH pool)
- Earns swap fees from WETH routes
- Gets 1.5x weight in global mint fee distribution
- Doesn't grant NFT ownership

### Fee Distribution

| Fee Type | Source | Recipients |
|----------|--------|------------|
| Swap fees (CARD) | 0.3% of swaps | Card-specific stakers (MasterChef) |
| Swap fees (WETH) | 0.3% of WETH swaps | WETH stakers (MasterChef) |
| Mint fees | 0.05 ETH per card | All stakers (weighted by LP shares + WETH) |

**MasterChef Pattern**: O(1) gas via accumulator:
```solidity
accRewardPerShare += newRewards / totalShares
pendingReward = userShares * accRewardPerShare - userDebt
```

## Parameters

| Parameter | Value | Description |
|-----------|-------|-------------|
| `MAX_CARDS` | 5,000 | Maximum cards in system |
| `MINT_FEE` | 0.05 ETH | Cost to create a card |
| `CARD_SUPPLY` | 10,000,000 | Tokens per card |
| `WAVES_PER_CARD` | 2,000 | WAVES minted per card |
| `SWAP_FEE` | 0.3% | Swap fee (30 bps) |
| `WETH_BOOST` | 1.5x | WETH staker reward multiplier |

### Distribution Breakdown

**WAVES** (2,000 per card):
- 25% (500) → AMM pool
- 75% (1,500) → Minter

**CARD** (10M per card):
- 75% (7.5M) → AMM pool
- 20% (2M) → Minter (auto-staked)
- 5% (500K) → Protocol

## Immutability

⚠️ **No admin. No proxy. No upgrades.**

- All contracts immutable once deployed
- Parameters hardcoded
- No pause function
- No emergency withdrawal
- What you deploy is what you get forever

## Quick Start

### Prerequisites

- [Foundry](https://getfoundry.sh/) (`forge`, `anvil`, `cast`)
- Node.js 20+ and npm; Python 3 (for the metadata/mint scripts)

`lib/forge-std` and `lib/openzeppelin-contracts` (v5.5.0) are committed in this repo, so no `forge install` is needed.

### Local Development

```bash
forge build
forge test -vv

# Full local suite: Anvil + deploy + mint cards + frontends
bash launch-dev.sh
```

`launch-dev.sh`:
1. Runs `forge test`
2. Starts Anvil on `0.0.0.0:8545` (chain ID 31337)
3. Deploys the Option B contracts via `script/LocalDeploy.s.sol`
4. Writes the deployed addresses into `frontend/src/contracts.ts` and, if present, `../cog-works/src/contracts/erc1142.ts`
5. Generates metadata and mints all cards from `../cog-works/public/data/cardData.json`
6. Builds and serves `frontend/` on :5173 and `../cog-works/` on :5174

The script locates `cog-works` as the sibling folder of `erc-1142`. If `cog-works` is missing, it skips the cog-works steps.

Manual deployment:

```bash
anvil --code-size-limit 50000 &
forge script script/LocalDeploy.s.sol --tc LocalDeployScript --rpc-url http://127.0.0.1:8545 --broadcast
```

**Expected test output**: `51 tests passed, 0 failed`

## Contract Sizes

Runtime sizes from `forge build --sizes` (all well within the EIP-170 limit of 24,576 bytes):

| Contract | Runtime size |
|----------|--------------|
| WhirlpoolRouter | 6,708 B |
| CardStaking | 10,430 B |
| SurfSwap | 6,262 B |
| WethPool | 4,752 B |
| GlobalRewards | 1,913 B |
| BidNFT | 3,100 B |
| WAVES | 1,942 B |
| CardToken | 1,542 B |
| WhirlpoolStaking (legacy, not deployed) | 13,761 B |

## Marketplace Frontend (removed)

The standalone `marketplace/` app was removed in this release. It did not build, because `marketplace/src/lib/` (`contracts.ts`, `utils.ts`, `wagmi.ts`) was missing from the repository. The only files cog-works used from it, the card-editor files `components/editor/types.ts`, `components/editor/CardPreview.tsx` and `components/editor/card-preview.css`, now live in `cog-works/src/marketplace/editor/`. See [../PATCH_NOTES.md](../PATCH_NOTES.md).

## Documentation

- [ARCHITECTURE.md](docs/ARCHITECTURE.md) — Detailed system architecture
- [MECHANICS.md](docs/MECHANICS.md) — Deep dive into AMM math and LP mechanics
- [DEPLOYMENT.md](docs/DEPLOYMENT.md) — Deployment guide
- [REVIEW.md](docs/REVIEW.md) — Items under review
- [SECURITY.md](SECURITY.md) — Security status and fixes
- [../README.md](../README.md) — Combined workspace guide (cog-works + erc-1142)

## Security Considerations

⚠️ This is experimental software. Use at your own risk.

Recent iterative hardening (see `SECURITY.md` for full details):

- **Fixed CRITICAL unbacked WETH bootstrap drain** — protocol now seeds real WAVES on first card creation. No more invented reserves.
- **Fixed HIGH cross-operator reentrancy** in GlobalRewards.
- **Fixed MEDIUM** broken `balanceOf()` on BidNFT.
- Previous zero-staked re-bootstrap edge case also resolved.
- Modern custom errors + locked min liquidity.

- **No professional audit** yet — this is research-grade hardening.
- **Complexity** — Novel ownership mechanics (active defense via staked LP) may have subtle economic edge cases.
- **Immutability** — No admin, no upgrades, no emergency functions by design.

See:
- [SECURITY.md](SECURITY.md)
- [docs/REVIEW.md](docs/REVIEW.md) (includes older items + status of fixes)

## License

MIT License (no LICENSE file is included in the repository).

## Contributing

This project is currently **under review**. Contributions welcome after initial audit.

## Credits

- Built on [Foundry](https://getfoundry.sh/)
- Uses [OpenZeppelin](https://openzeppelin.com/contracts/) contracts

---

**Remember**: With great power comes great gas costs. Defend your NFTs wisely. 🌊
