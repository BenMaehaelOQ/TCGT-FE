# Architecture Documentation

## System Overview

Whirlpool is an AMM where the largest staker of a card owns its NFT. Five contracts do the work, with staking split across
three of them:

1. **WhirlpoolRouter** — Entry point, orchestrates card creation
2. **SurfSwap** — AMM engine, handles all swaps and liquidity
3. **CardStaking** — Card token staking, LP shares, ownership tracking, card swap-fee distribution
4. **WethPool** — WETH/WAVES LP staking, WETH swap-fee distribution
5. **GlobalRewards** — Global weight registry and ETH mint-fee distribution hub

`WhirlpoolStaking.sol` is the earlier monolithic staking contract that combined items 3–5. It is still in `src/` but is not deployed by the current scripts.

Supporting contracts:
- **WAVES** — Hub token (ERC-20, 10M max supply)
- **CardToken** — Per-card ERC-20 (10M fixed supply each)
- **BidNFT** — Dynamic ownership NFT (non-transferable)

## Contract Interaction Diagram

```
                    User/Frontend
                          │
                          ↓
              ┌───────────────────────┐
              │  WhirlpoolRouter.sol  │
              │  ────────────────────  │
              │  createCard()          │
              └───────────────────────┘
                   │    │    │    │
        ┌──────────┘    │    │    └─────────┐
        ↓               ↓    ↓              ↓
   ┌─────────┐   ┌──────────┐   ┌──────────────┐
   │ WAVES   │   │CardToken │   │   BidNFT     │
   │ .mint() │   │ (deploy) │   │  .mint()     │
   └─────────┘   └──────────┘   └──────────────┘
                       │                  │
                       ↓                  │
              ┌────────────────┐          │
              │  SurfSwap.sol  │←─────────┤
              │  ─────────────  │          │
              │ initializePool()│          │
              └────────────────┘          │
                   ↕                      │
        ┌────────────────────────┐        │
        │   CardStaking.sol      │←───────┘
        │ ─────────────────────   │
        │ registerCard()          │
        │ autoStake()             │
        │ ownerOfCard()           │
        └────────────────────────┘
                   ↕
        ┌────────────────────────┐
        │        Users           │
        │  ───────────────────    │
        │  stake() / unstake()   │
        │  swapExact()           │
        │  claimRewards()        │
        └────────────────────────┘
```

## Data Flow

### 1. Card Creation

**User → WhirlpoolRouter.createCard()**

```
Step 1: Router deploys new CardToken (10M supply to Router)
Step 2: Router calls WAVES.mint() for 2000 WAVES
        ├─ 500 WAVES to Router
        └─ 1500 WAVES to User
        First card only: 375 to Router, 1125 to User, 500 to seed the WETH pool

Step 3: Router calculates distributions
        CardToken (10M):
        ├─ 7.5M to Router (for AMM)
        ├─ 2M to Router (for auto-stake)
        └─ 500K to Protocol

Step 4: Router → CardStaking.registerCard(cardId, token)
        (Registers token address)

Step 5: Router → SurfSwap.initializePool(cardId, token, 500 WAVES, 7.5M CARD)
        (Transfers tokens, initializes reserves)

Step 6: Router → CardStaking.autoStake(cardId, user, 2M)
        (User becomes first staker → NFT owner)

Step 7: Router → BidNFT.mint(cardId, tokenURI)
        (Mints NFT, ownerOf() reads from CardStaking)

Step 8: Router → GlobalRewards.distributeMintFee{value: 0.05 ETH}
        (Mint fee distributed to all stakers)
```

### 2. Swapping (CARD → WAVES)

**User → SurfSwap.swapExact(cardToken, WAVES, amount, minOut)**

```
Step 1: User transfers CARD tokens to SurfSwap
Step 2: SurfSwap calculates output using constant product formula
        amountOut = wavesReserve - (wavesReserve * cardReserve) / (cardReserve + amountIn)
Step 3: Take 0.3% from the input (stays in the pool) and 0.3% from the WAVES output (to stakers)
Step 4: Update reserves:
        ├─ cardReserve += amountIn
        └─ wavesReserve -= amountOut
Step 5: Proportionally INCREASE stakedCards:
        stakedIncrease = amountIn * stakedCards / cardReserve
        stakedCards += stakedIncrease
Step 6: Transfer fee to CardStaking
Step 7: CardStaking.distributeSwapFees(cardId, fee)
        ├─ Increment accWavesPerShare
        └─ Stakers can harvest later
Step 8: Transfer WAVES output to user
```

**Key**: selling a card raises every staker's effective balance. Buying one (WAVES → CARD) does the opposite:
`stakedCards` falls in proportion, and the only fee is 0.3% of the WAVES paid in. Shares never change in a swap.

### 3. Staking (Single-sided LP)

**User → CardStaking.stake(cardId, amount)**

```
Step 1: User transfers CARD tokens to CardStaking
Step 2: Harvest pending rewards for user
Step 3: Calculate LP shares to mint:
        IF totalShares == 0:
            shares = amount (1:1 bootstrap)
        ELSE:
            currentStaked = SurfSwap.getStakedCards(cardId)
            shares = amount * totalShares / currentStaked
Step 4: CardStaking → SurfSwap.addToCardReserve(cardId, amount)
        ├─ cardReserve += amount
        └─ stakedCards += amount
Step 5: Update user's shares
Step 6: Update debts (MasterChef pattern)
Step 7: Check if user now has most shares
        IF userShares > currentOwnerShares:
            ├─ currentOwner = user
            ├─ Emit OwnerChanged event
            └─ BidNFT.ownerOf() now returns user
```

### 4. Unstaking

**User → CardStaking.unstake(cardId, shares)**

```
Step 1: Harvest pending rewards
Step 2: Calculate proportional card tokens:
        stakedCards = SurfSwap.getStakedCards(cardId)
        cardAmount = shares * stakedCards / totalShares
Step 3: Update shares
Step 4: CardStaking → SurfSwap.removeFromCardReserve(cardId, cardAmount)
        ├─ cardReserve -= cardAmount
        └─ stakedCards -= cardAmount
Step 5: Transfer CARD tokens to user
Step 6: IF user was owner:
            _findNewOwner() scans the card's stakers and the largest becomes owner, in the same transaction
```

### 5. Fee Distribution (MasterChef Pattern)

**Swap Fee Distribution:**

```
When swap occurs:
    fee = swapAmount * 0.003
    CardStaking.distributeSwapFees(cardId, fee)
    
In distributeSwapFees():
    accWavesPerShare += fee * ACC_PRECISION / totalShares
    
When user harvests:
    pending = userShares * accWavesPerShare / ACC_PRECISION - userDebt
    Transfer pending WAVES to user
    userDebt = userShares * accWavesPerShare / ACC_PRECISION
```

**Mint Fee Distribution:**

```
When card created:
    GlobalRewards.distributeMintFee{value: 0.05 ETH}
    
In distributeMintFee():
    accEthPerWeight += 0.05 ETH * ACC_PRECISION / totalGlobalWeight
    
Where totalGlobalWeight includes:
    ├─ All card LP shares (1x weight)
    └─ All WETH staked (1.5x weight)
    
When user harvests:
    pending = userWeight * accEthPerWeight / ACC_PRECISION - userDebt
    Credit claimableEth[user]; the user collects it with withdrawRewards()
```

## Storage Layout

### SurfSwap

```solidity
struct CardPool {
    address token;          // Card token address
    uint256 wavesReserve;   // WAVES in pool
    uint256 cardReserve;    // Total card tokens (AMM + staked)
    uint256 stakedCards;    // Portion from staking (subset of cardReserve)
}

mapping(uint256 => CardPool) cards;
mapping(address => uint256) tokenToCard;
mapping(address => bool) isCardToken;

uint256 wavesWethReserve;  // WAVES in WETH pool
uint256 wethReserve;        // WETH in pool (virtual from staking)
```

### CardStaking (card staking + ownership)

```solidity
struct CardStake {
    address token;              // Card token address
    uint256 totalShares;        // Total LP shares issued
    uint256 totalStaked;        // Tracked separately (informational)
    address currentOwner;       // Current NFT owner
    uint256 ownerShares;        // Owner's share count
    uint256 accWavesPerShare;   // MasterChef accumulator
}

mapping(uint256 => CardStake) cardStakes;
mapping(uint256 => mapping(address => uint256)) userCardShares;
mapping(uint256 => mapping(address => uint256)) userCardDebt;

```

### WethPool (WETH staking)

```solidity
uint256 totalWethShares;
uint256 totalWethDeposited;
uint256 accWavesPerWethShare;
mapping(address => uint256) userWethShares;
mapping(address => uint256) userWethDebt;
```

### GlobalRewards (weight registry + mint fee hub)

```solidity
uint256 accEthPerWeight;
uint256 totalGlobalWeight;
mapping(address => uint256) userGlobalWeight;
mapping(address => uint256) userGlobalDebt;
address immutable cardStaking;         // operator fixed at construction
address immutable wethPool;            // operator fixed at construction
mapping(address => uint256) claimableEth; // harvested ETH awaiting withdrawRewards()
```

### WhirlpoolRouter

```solidity
uint256 totalCards_;
mapping(uint256 => address) cardTokens;
```

### BidNFT

```solidity
mapping(uint256 => string) _tokenURIs;
mapping(uint256 => bool) _exists;
```

## Security Considerations

### Address Prediction Pattern

Router deployment uses CREATE address prediction to allow circular dependencies:

```solidity
uint256 nonce = vm.getNonce(deployer);
address predictedRouter = vm.computeCreateAddress(deployer, nonce + 6);
```

**Risk**: If nonce calculation is wrong, deployment fails. 
**Mitigation**: Deploy script uses fixed sequence, tested in Whirlpool.t.sol.

### Reentrancy Protection

All state-changing functions use `nonReentrant` modifier from OpenZeppelin.

**Critical paths**:
- stake/unstake (modifies shares + harvests rewards)
- swap (modifies reserves + distributes fees)
- WETH operations (sends ETH)

### Integer Arithmetic

Uses Solidity 0.8.20 built-in overflow protection.

**Precision loss**:
- MasterChef accumulators use `ACC_PRECISION = 1e18`
- Share calculations round down (favors existing stakers)

### Front-running

**Ownership Changes**: 
- Ownership follows transaction order, so stakes can be front-run

**Slippage**:
- `swapExact` takes `minAmountOut`
- `swapStake` and `batchSwapStake` take `minCardsOut`; the batch minimum covers all sources together
- All three revert with `SlippageExceeded`

### stakedCards Proportional Tracking

When swaps occur, `stakedCards` is adjusted proportionally. Edge case:

If `stakedCards > cardReserve` (should never happen), `removeFromCardReserve` clamps:
```solidity
if (stakedReduction > pool.stakedCards) stakedReduction = pool.stakedCards;
```

**Potential issue**: Rounding errors over many swaps could cause drift.
**Impact**: Minimal (< 1 wei per swap), self-correcting over time.

### WETH Pool Bootstrap

The earlier design invented 500 WAVES of *unbacked* virtual liquidity on the first WETH stake. That allowed the first staker to drain real WAVES, and it was fixed in the July 2026 security pass (see [../SECURITY.md](../SECURITY.md)).

**Current behavior**: `WhirlpoolRouter.createCard()` seeds the WETH pool with 500 **real** WAVES when the first card (card 0) is created, via `SurfSwap.seedWethLiquidity()`. No virtual reserves are invented, and 1 wei of WAVES is locked as minimum liquidity. Check with `SurfSwap.isWethPoolSeeded()`.

## Gas Optimization

### MasterChef Pattern

O(1) gas regardless of number of stakers:
- Per-share accumulator
- User debt tracking
- No loops over stakers

### Batch Operations

- `CardStaking.batchSwapStake(fromCardIds[], toCardId, minCardsOut)` moves all of the caller's shares from several cards into one target card in a single transaction.
- Rewards are still claimed per card (`claimRewards(cardId)`); there is no `harvestAll()`.

### View Functions

All view functions are free (off-chain):
- `getPrice()`
- `effectiveBalance()`
- `pendingRewards()`
- `ownerOfCard()`

## Upgrade Path

**There is none.** Contracts are immutable.

If bugs are found post-deployment:
1. Deploy new system
2. Migrate users manually
3. Original system continues forever

This is by design for trustlessness.

## Dependencies

- OpenZeppelin Contracts 5.5.0 (vendored in `lib/openzeppelin-contracts`)
  - ReentrancyGuard
  - SafeERC20
  - ERC20
  - ERC721
- Foundry (Forge, Anvil)

## Contract Addresses (Mainnet - TBD)

```
Not deployed. Local Anvil addresses are written into
`frontend/src/contracts.ts` and `../cog-works/src/contracts/erc1142.ts` by `launch-dev.sh`.
```

See [DEPLOYMENT.md](DEPLOYMENT.md) for deployment instructions.
