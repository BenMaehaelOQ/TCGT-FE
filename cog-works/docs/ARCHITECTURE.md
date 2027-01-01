# Site architecture

How the site in `cog-works/` fits together. For the contracts see
[erc-1142/docs/ARCHITECTURE.md](../../erc-1142/docs/ARCHITECTURE.md); for the game, [its README](../game/README.md).

## Two pages

| Page | Entry | Source |
|---|---|---|
| Site, `/` | `index.html` | `src/` |
| Game, `/game/` | `game/index.html` | `game/src/` |

They share a build and nothing else. The hub opens the game as an ordinary page load, and the game does not read the
wallet or the chain.

## Folders

```
src/
├── App.tsx             Menu, addresses, scrolling, effects
├── components/         Hub, cards, editor panels, mint panel
├── pages/              Factory, staking, swap, Mumu v1 and v2
├── hooks/              useWhirlpool, useCardData, usePaletteExtractor
├── contracts/          Addresses, ABIs, wagmi setup, local RPC
├── lib/                Wallets, Scatter mints, mainnet, categories, culled cards
├── data/               culledCards.json
└── marketplace/editor/ Card editor fields and preview
```

## The hub

`App.tsx` holds the menu in `heroItems` and passes it to `GearHero`, which draws the cogs.

- **Scrolling.** The hub is the first screen and the open page is below it. Stopping between the two snaps to the nearer
  one. A lock stops the snap from fighting scrolls the site starts itself.
- **The cog.** The whole hub, cog included, is fixed in place with the cog at the exact center of the viewport. Pages sit
  on a higher layer and slide over it. The cog only opens the menu; it is not a way back. Heights use `dvh`, so the
  center stays true when a phone's address bar is showing.
- **Lightning.** Each art medallion carries a marker on its fingertip (`data-pepe-fingertip`). `LightningBolt` reads those
  markers, so bolts follow the medallions at every screen size. With the medallions off, bolts start at the screen corners.
- **Addresses.** Pages are hashes. Opening a page adds to history; closing a card window replaces the entry.

## Where card data comes from

| Page | Lists | Without a chain |
|---|---|---|
| Staking | Cards on the chain | `cardData.json` |
| Swap | Cards on the chain, minus culled ones | `cardData.json` |
| Factory | The card being edited | The same |

Art, text and colors always come from `cardData.json`, matched by name. A card forged a moment ago shows before that file
has been read again.

`lib/culledCards.ts` decides what to hide from the market: a card is hidden if its name is in `culledCards.json` and it is
not in `cardData.json`.

## Reading the chain

`useWhirlpool` keeps one store for the whole site, outside React, so every page sees the same numbers.

- Data is reused for 2 minutes, unless the wallet changes.
- `Staked`, `Unstaked`, `OwnerChanged` and `Swap` events trigger a reload.
- It also reloads every 30 seconds.

Two numbers must not be confused: `myShares` is what the contracts take, and `myStake` is what those shares are worth in
tokens. Show `myStake`; send `myShares`.

## Networks

| Network | Used for | Set by |
|---|---|---|
| Anvil, 31337 | Everything Whirlpool | `VITE_ANVIL_RPC_URL`, `src/contracts/erc1142.ts` |
| Ethereum mainnet, 1 | Mumu Frens | `VITE_MAINNET_RPC_URL`, `src/lib/scatterMint.ts` |

`WHIRLPOOL_ADDRESS` is an old name for the `CardStaking` address.

## Quotes

Swap quotes are worked out in the browser with the contracts' formula. They take 0.3% off both sides of every hop. The
contracts take the second fee only when a card or WETH is sold for WAVES, so some quotes are about 0.3% low. See [MECHANICS.md](../../erc-1142/docs/MECHANICS.md).

## Forging a card

`POST /api/mint-card` is a Vite plugin in `vite.config.ts`. It writes the card into `cardData.json` and `metadata/`, then
the wallet sends `createCard`. The endpoint exists only in the dev server.

## Images

Anything in `public/` is deployed. Mumu Frens v2 originals live in `masters/` for that reason; card art originals are
still in `public/images/card-images/arts/`. `npm run thumbs` makes the WebP copies the site shows.
`vercel.json` caches built files for a year and images for a week.
