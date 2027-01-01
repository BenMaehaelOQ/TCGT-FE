# Known issues

What is unfinished or wrong today, checked against the code on 2027-01-01.

## Whirlpool pages

- **Cash Out fails.** It asks for at least 0.99 WETH per WAVES (or per card token), whatever the real price is. At normal
  prices the contract refuses with `SlippageExceeded`. The fix is to base the minimum on the quote already shown on the
  page (`handleCashOut` in `cog-works/src/pages/SwapPage.tsx`).
- **Buy WAVES is barely protected from price moves.** It uses the same formula, which here gives a minimum far below the
  real price.
- **Swaps from several sources can fail.** The minimum for the whole swap is applied to each part separately.
- **The "takes ownership" hint is unreliable.** It compares tokens with the owner's shares, which are different units after
  any trade. Card tokens bought with WAVES also land in your wallet, and count only once you stake them.
- **The price chart is made up.** The card window's Chart tab draws random points that end at the current price.
- **The rewards breakdown is made up.** The staking page splits pending rewards 70 / 20 / 10, including "Ownership
  Bonuses". The contracts have no such split and no owner bonus.
- **Removed cards on an old chain.** The swap market hides the 188 cards cut from the deck. The staking page does not, so a
  chain seeded before the cut still shows them there. A freshly seeded chain has only current cards.

## Card factory

- Forging works only with the dev server and a local chain.
- If you reject the transaction, the card is already saved to `cardData.json`.

## Game

- Zombie is the only card with a 3D model, so it is the only one that can be summoned.
- Test keys still work in matches: J and K drain health, N rebuilds the map.
- The game has its own copy of the older 292-card list in `public/game/data/`.

## Hub

- Two cogs in the main menu are placeholders (Generic-3 and Generic-4).

## Contracts

- No professional audit, and no testnet or mainnet deployment.
- `swapStake` and `batchSwapStake` take no minimum-received value.
- See [erc-1142/docs/REVIEW.md](../erc-1142/docs/REVIEW.md).

## Packages

- `npm audit` in `cog-works` last reported moderate advisories under `node-vibrant`. The only fix offered was a breaking
  downgrade.
