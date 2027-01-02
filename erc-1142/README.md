# Whirlpool AMM — ERC-1142 Bid-to-Own NFT System

> Under review: no professional audit, and no testnet or mainnet deployment. See [REVIEW.md](docs/REVIEW.md) and
> [SECURITY.md](SECURITY.md). New to this? Start with [Ownership](../docs/OWNERSHIP.md).

[![License: GPL v3](https://img.shields.io/badge/License-GPLv3-blue.svg)](https://www.gnu.org/licenses/gpl-3.0.html)
[![Forge Tests](https://img.shields.io/badge/tests-78%2F78%20passing-brightgreen)]()
[![Solidity](https://img.shields.io/badge/solidity-0.8.20-blue)]()

## Overview

Whirlpool is an AMM where **the biggest staker of a card owns its NFT**. Staked tokens stay in the trading pool, so
ownership is a live position rather than a receipt.

- **Stake to own.** Most shares wins. A challenger needs strictly more than the owner.
- **Trades move the target.** Buying a card lowers every staker's token balance, which makes taking over cheaper. It never
  changes anyone's shares, so a trade alone never changes the owner.
- **Defend or lose it.** Stake more to stay ahead.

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

The website that uses these contracts is [../cog-works/](../cog-works/README.md).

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

The first card is different: 375 WAVES to its pool, 1,125 to the minter and 500 to seed the WETH pool.

### Trading and staking

| Route | Path |
|---|---|
| Card ↔ WAVES, WAVES ↔ WETH | Direct |
| Card ↔ card, card ↔ WETH | Two hops through WAVES |

Each hop costs 0.3% on the way in. Selling a card or WETH for WAVES costs another 0.3% on the way out.

`effectiveBalance = shares × stakedCards / totalShares`. `swapStake` and `batchSwapStake` move a stake between cards in one
transaction. [MECHANICS.md](docs/MECHANICS.md) has the formulas and worked examples.

### Rewards

| Fee | Goes to |
|---|---|
| Card trades | That card's stakers, in WAVES |
| WETH trades | WETH stakers, in WAVES |
| 0.05 ETH per new card | Everyone staked, by weight, in ETH |

WETH shares weigh 1.5× in the last row. Owners get no bonus. ETH is credited first, then collected with
`withdrawRewards()`.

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
2. Starts Anvil on `127.0.0.1:8545` (chain ID 31337)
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

**Expected test output**: `78 tests passed, 0 failed`

## Contract Sizes

Runtime sizes from `forge build --sizes` (all well within the EIP-170 limit of 24,576 bytes):

| Contract | Runtime size |
|----------|--------------|
| WhirlpoolRouter | 7,799 B |
| CardStaking | 10,688 B |
| SurfSwap | 6,535 B |
| WethPool | 4,709 B |
| GlobalRewards | 2,479 B |
| BidNFT | 3,119 B |
| WAVES | 2,082 B |
| CardToken | 1,666 B |

## Documentation

- [ARCHITECTURE.md](docs/ARCHITECTURE.md) — Detailed system architecture
- [MECHANICS.md](docs/MECHANICS.md) — Deep dive into AMM math and LP mechanics
- [DEPLOYMENT.md](docs/DEPLOYMENT.md) — Deployment guide
- [REVIEW.md](docs/REVIEW.md) — Items under review
- [SECURITY.md](SECURITY.md) — Security status and fixes
- [../README.md](../README.md) — The whole project

## Security

Experimental, and **not professionally audited**. Internal review found and fixed one critical, one high and several lesser
issues, listed in [SECURITY.md](SECURITY.md). There is no admin, pause or upgrade, so a bug found after deployment cannot
be patched.

## License

[GNU General Public License, version 3](../LICENSE)

## Credits

- Built on [Foundry](https://getfoundry.sh/)
- Thanks to BᛉNᛉ, the Grok bot, for help and guidance
- Uses [OpenZeppelin](https://openzeppelin.com/contracts/) contracts

---

**Remember**: With great power comes great gas costs. Defend your NFTs wisely. 🌊
