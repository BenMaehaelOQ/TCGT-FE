# Mechanics

The math behind Whirlpool. For the player's view, start with [Ownership](../../docs/OWNERSHIP.md). Every example is
worked from the formulas in `src/`. The takeover example was also run against deployed contracts, with the same result.

Examples start from a card just forged, not the first one: **500 WAVES and 9,500,000 card tokens**, of which 2,000,000
are staked.

## Swaps

Each card has a constant-product pool against WAVES: `x × y = k`. Staked tokens are part of the pool, so the card side is
all 9,500,000, not the 7,500,000 it was seeded with.

```
after_fee = amount_in × 0.997
out       = reserve_out − (reserve_in × reserve_out) / (reserve_in + after_fee)
```

Whether a second fee comes off the output depends on the direction:

| Swap | Fee on input | Fee on output |
|---|---|---|
| WAVES → card | 0.3%, to the card's stakers | None |
| Card → WAVES | 0.3%, stays in the pool | 0.3%, to the card's stakers |
| WAVES → WETH | 0.3%, to WETH stakers | None |
| WETH → WAVES | 0.3%, stays in the pool | 0.3%, to WETH stakers |

Fees to stakers are always in WAVES. `swapExact` reverts with `SlippageExceeded` if the result is below `minAmountOut`.

**Buy with 100 WAVES.** 0.3 goes to stakers and 99.7 into the pool. Out come 1,579,373 card tokens, and the pool is left
with 599.7 WAVES and 7,920,627 tokens.

**Swap 1,000,000 of card A for card B**, both new. 1,000,000 A gives 47.35 WAVES, which buys 819,528 B. Most of the 18%
loss is price impact: one million tokens is a large trade for a new pool.

## Staking shares

| Situation | Shares you get |
|---|---|
| Nobody is staked, or nothing staked is left | `amount` |
| Otherwise | `amount × total_shares / staked_tokens` |

Staking adds your tokens to the pool and to `stakedCards`. Unstaking pays `shares × stakedCards / total_shares` and takes
the same from both. Because staking moves the pool's card side, it lowers the card's price, and unstaking raises it.

## What trades do to stakers

A trade changes `stakedCards` in proportion to the pool:

```
buy:   stakedCards −= tokens_out × stakedCards / cardReserve
sell:  stakedCards += tokens_in  × stakedCards / cardReserve
```

So the staked part keeps the same percentage of the pool, and each staker's balance moves with it:

```
effectiveBalance = shares × stakedCards / total_shares
```

After the 100 WAVES buy above, `stakedCards` falls from 2,000,000 to 1,667,500. The only staker still has 2,000,000
shares, now worth 1,667,500 tokens.

**Shares do not change in a trade, so a trade cannot change the owner.**

## Taking over

To pass an owner holding `O` shares, a newcomer must stake **more than** `O × stakedCards / total_shares` tokens. That is
the owner's effective balance, so the target falls as the newcomer buys.

With the owner as the only staker:

| WAVES spent | Tokens bought | Owner's effective balance | Shares from staking them all | Owner |
|---|---|---|---|---|
| 105 | 1,644,670 | 1,653,754 | 1,989,015 | Unchanged |
| 106 | 1,657,601 | 1,651,031 | 2,007,958 | Newcomer |

## Who owns the card

- After a stake, the staker becomes owner if their shares are **strictly greater** than the owner's.
- When the owner's shares fall, the contract scans the card's stakers and picks the largest.
- With no stakers, the owner is the zero address.

The scan costs more gas with more stakers. Anyone whose shares reach zero is taken off the list, but small open stakes
stay on it.

## Moving a stake

`swapStake(from, to, shares, minCardsOut)` does card → WAVES → card in the pools' books without moving card tokens, then stakes the
result. Fees match the two ordinary swaps. `batchSwapStake(fromIds, to, minCardsOut)` moves the caller's whole position from each card.

`minCardsOut` is the least target card tokens to accept, for all sources together in a batch. Below it the whole call
reverts with `SlippageExceeded`.

## Rewards

Swap fees and forge fees both use a running total per share, so paying out costs the same however many stakers there are:

```
acc     += reward × 1e18 / total_shares
pending  = shares × acc / 1e18 − debt
```

**Example.** Alice has 2,000,000 shares and Bob 1,000,000. A 10 WAVES fee gives Alice 6.67 and Bob 3.33.

**Forge fees** (0.05 ETH) use weight across every pool:

| Stake | Weight |
|---|---|
| Card shares | 1 per share |
| WETH pool shares | 1.5 per share |

Ten WETH shares weigh 15. The 2,000,000 shares from forging one card weigh 2,000,000. The boost is real, but small next to
card stakes.

ETH is credited first and sent when the user calls `withdrawRewards()`. A forge fee is refused if nothing is staked.

## The WETH pool

The first card seeds it with 500 WAVES, paid from that card's own 2,000. Trading starts once someone stakes WETH.

Shares are 1:1 for the first staker and proportional after. `unstakeWETH` pays a share of **both** WETH and WAVES, so
stakers carry the pool's price risk.

## Edge cases

- **Everyone unstakes.** The next stake starts again at 1:1. Pool liquidity stays.
- **Rounding.** Divisions round down.
- **Trades ahead of yours.** Stakes, buys and ownership changes can all be front-run. `minAmountOut` protects ordinary
  swaps only.
- **Smallest stake.** 1 wei.
