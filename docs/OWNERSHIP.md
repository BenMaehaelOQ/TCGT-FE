# Ownership in the Whirlpool

**Whoever has the most staking shares in a card owns it.** Owning a card is a position you hold, not a receipt you keep.
Anyone can take it by out-staking you, and the card NFT follows automatically.

> Whirlpool runs on a local test chain only. There is no testnet or mainnet deployment, and no professional audit.

## Three tokens

| Token | What it is |
|---|---|
| **Card token** | One per card, 10,000,000 each. Stake it to compete for the card |
| **WAVES** | The currency every card trades against. 2,000 minted per card, 10,000,000 at most |
| **WETH** | Wrapped ETH. The way in and out |

Every trade goes through WAVES, so card-to-card is two trades.

## Shares and tokens

Staking puts your card tokens into the card's trading pool and gives you **shares**. Two numbers matter:

- **Shares** decide who owns the card. Only staking, unstaking and moving a stake change them.
- **Effective balance** is how many tokens your shares are worth now: `your shares × staked tokens ÷ all shares`.

Because staked tokens sit in the pool, other people's trades change what your shares are worth:

- Someone **buys** the card: staked tokens leave the pool, and every staker's effective balance drops.
- Someone **sells** the card: it rises again.

A trade never changes anyone's shares, so **a trade alone never changes the owner**. What it does is make the next stake
cheaper: after a big buy, each token staked earns more shares.

## Taking a card: a real run

These numbers come from running the contracts. Alice has just forged a card and holds 2,000,000 shares. The pool has
500 WAVES and 9,500,000 card tokens.

| Step | Bob spends 105 WAVES | Bob spends 106 WAVES |
|---|---|---|
| Card tokens Bob receives | 1,644,670 | 1,657,601 |
| Alice's effective balance after his buy | 1,653,754 | 1,651,031 |
| Owner after his buy | Alice | Alice |
| Shares Bob gets by staking it all | 1,989,015 | 2,007,958 |
| Alice's shares | 2,000,000 | 2,000,000 |
| **Owner after his stake** | **Alice** | **Bob** |

A freshly forged card with no other stakers therefore falls to about 106 WAVES. The person who forged it received 1,500.

Ties go to the current owner: a challenger needs strictly more shares.

## Keeping a card

- Stake more. Your shares only have to stay ahead of the next-largest staker.
- Watch large buys. They are the usual sign that someone is about to stake.

If the owner unstakes or moves enough shares to fall behind, the card passes to the largest remaining staker. If nobody
is left, it has no owner until someone stakes.

## Moving a stake

**Swap stake** moves a position from one card to another in one transaction. You may gain one card and lose another at
the same time. It pays the same fees as two trades. `swapStake` and `batchSwapStake` take no minimum-received value, so
the result can be worse than quoted if someone trades just ahead of you.

## Fees and rewards

| You pay | Who gets it |
|---|---|
| 0.3% on the WAVES you spend buying a card | That card's stakers, in WAVES |
| 0.3% on the card tokens you sell | Stays in the pool |
| 0.3% on the WAVES you receive from that sale | That card's stakers, in WAVES |
| The same rates on WETH trades | WETH stakers, in WAVES |
| 0.05 ETH to forge a card | Everyone staked anywhere, in ETH |

Rewards follow shares. **The owner gets no bonus** beyond having the most shares, and every other staker earns too.

WAVES rewards are paid when you claim. ETH rewards take a second step, `withdrawRewards()`, which the site's claim
button sends for you.

## The WETH pool

Staking WETH gives traders a way out to ETH and earns fees on WETH trades. It never makes you a card owner. When you
unstake you receive **both** WETH and WAVES, in whatever mix the pool holds, so you can get back less WETH than you put in.

WETH shares count 1.5× toward forge fees. Card shares are counted in millions and WETH shares in single units, so in
practice nearly all of a forge fee goes to card stakers.

## The card NFT

Each card has an NFT whose `ownerOf` always reads the current top staker. That makes it unlike an ordinary NFT:

- It cannot be transferred or approved.
- `balanceOf` is refused.
- No `Transfer` event is sent when the owner changes. Watch `OwnerChanged` on `CardStaking` instead.

Wallets and marketplaces that rely on those will not show it correctly.

## No one is in charge

There is no admin, pause, upgrade or refund. Once deployed, the rules cannot change, for better or worse.

**Go deeper:** [the math](../erc-1142/docs/MECHANICS.md) · [the contracts](../erc-1142/docs/ARCHITECTURE.md) ·
[security status](../erc-1142/SECURITY.md)
