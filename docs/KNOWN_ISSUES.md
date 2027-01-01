# Known issues

What is unfinished or wrong today, checked against the code on 2027-01-01.

## Whirlpool pages

- **The "takes ownership" hint is unreliable.** It compares tokens with the owner's shares, which are different units after
  any trade. Card tokens bought with WAVES also land in your wallet, and count only once you stake them.
- **The price chart is made up.** The card window's Chart tab draws random points that end at the current price.
- **The rewards breakdown is made up.** The staking page splits pending rewards 70 / 20 / 10, including "Ownership
  Bonuses". The contracts have no such split and no owner bonus.
- **Cards outside the deck are out of reach on the site.** The staking and swap pages show only cards in `cardData.json`. On
  an older chain you can't unstake or sell a removed card there. The contracts still allow both.

## Card factory

- Forging works only with the dev server and a local chain.
- If you reject the transaction, the card is already saved to `cardData.json`.

## Game

- Zombie is the only card with a 3D model, so it is the only one that can be summoned. It was cut from
  the site's deck, but the game does not start without it.
- Just under 1% of floor edges are open (about 9 m per map), mostly under ramps, where walls are left out on purpose.
  Walking stops at the edge, but a jump or roll can carry a fighter over it. They come back at their spawn, or land on
  the wall top of a lower floor, where they may have to jump to get off.
- Test keys still work in matches: J and K drain health, N rebuilds the map.
- The game has its own copy of the card list, plus Zombie, in `public/game/data/`.

## Hub

- Two cogs in the main menu are placeholders (Generic-3 and Generic-4).

## Contracts

- No professional audit, and no testnet or mainnet deployment.
- The old demo page in `erc-1142/frontend` still sends every swap with no minimum.
- See [erc-1142/docs/REVIEW.md](../erc-1142/docs/REVIEW.md).

## Packages

- `npm audit` in `cog-works` last reported moderate advisories under `node-vibrant`. The only fix offered was a breaking
  downgrade.
