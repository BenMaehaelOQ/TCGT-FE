# Components and hooks

What each piece in `src/` is for. Props are typed in the files themselves; only the ones worth explaining are listed.

## Hub

| Component | Does |
|---|---|
| `GearHero` | The big cog, its ring and each cog's options |
| `PepePair` | The two art medallions. Each marks its fingertip for the lightning |
| `LightningBolt` | Bolts from the fingertips to the open cogs, drawn on a canvas |

### Menu items

The menu is the `heroItems` list in `App.tsx`.

| Field | Meaning |
|---|---|
| `label`, `icon` | Name, and a fallback icon if there is no image |
| `innardSrc` | Image inside the cog, cropped to a circle |
| `innardWebp`, `innardPoster` | Lighter animated version, and a still |
| `innardSpin` | Seconds per turn, if the image should spin |
| `innardPosition`, `innardBg` | Crop position, and a background behind the image (`innardBg` on options only) |
| `href` | Opens a link instead of a page |
| `subItems` | The cog's options. An option's `id` is its page address |
| `keepMenu` | Keeps the menu open after a click, as the Effects switches do |

## Cards

| Component | Does |
|---|---|
| `WavesCard` | Draws one card from `WavesCardData`. 5:7 |
| `CardFromData` | Finds a card by name in `cardData.json` and draws it |
| `CardDetailModal` | One card up close: stats, activity, chart, stake and unstake |
| `CardFilterBar` | Search box, filter chips and menus above a card grid |

- `width={0}` makes a card fill its parent. It is the default for `CardFromData`; `WavesCard` defaults to 400.
- `artQuality` is `thumb` or `full`. Use `thumb` in grids.
- `fallbackData` is drawn when the card is not in `cardData.json` yet. `buildFallbackCard()` makes it.

## Card factory

| Component | Does |
|---|---|
| `CogPartSelector` | Identity, Artwork, Stats and Flavor buttons |
| `CogPartEditor` | The form for the chosen part |
| `CardPreview` (`marketplace/editor/`) | The live card |

To add a field, add it to `CARD_PARTS` in `marketplace/editor/types.ts`. Types: `string`, `number`, `textarea`, `select`,
`image`, `palette`.

## Pages

| Page | Address |
|---|---|
| `MintPage` | `#whirlpool-mint` |
| `StakingDashboard` | `#whirlpool-stake` |
| `SwapPage` | `#whirlpool-swap` |
| `MumuV1Mint` | `#mumu-v1` |
| `MumuGallery` | `#mumu-v2` |

## Shared

| Component | Does |
|---|---|
| `ScatterMintPanel` | Mint panel for either Mumu Frens collection (`collectionId`: `v1` or `v2`) |
| `Logo` | One of the ten gold logos in `public/icons/logos/`. `logoUrl()` gives its path |
| `SnapCarousel` | Side-by-side columns that become a swipeable carousel on small screens |
| `WhirlpoolTerminal` | Scrolling log of chain activity |
| `ToastProvider`, `useToast()` | `success`, `error` and `info` messages |

Show a success message only after the transaction succeeds. Every action in `useWhirlpool` throws on failure, so a
`try`/`catch` is enough.

## Hooks

### `useWhirlpool()`

Everything on the local chain.

| Group | Members |
|---|---|
| Cards | `cards`, `selectedCard`, `createCard`, `lastCreatedCard`, `loadCards`, `getCardEvents` |
| Trading | `swap`, `swapStake`, `batchSwapStake`, `wrapEth` |
| Staking | `stake`, `unstake`, `claimRewards`, `withdrawGlobalEth` |
| WETH pool | `stakeWETH`, `unstakeWETH`, `myWethShares`, `claimableWeth`, `claimableWaves` |
| Balances | `ethBalance`, `wavesBalance`, `wethBalance`, `pendingGlobal` |
| Wallet | `isConnected`, `address`, `chainId`, `connect`, `disconnect` |
| Status | `loading`, `logs`, `clearLogs` |

- `swap(from, to, amount, …, minOut)` takes `waves`, `weth` or `card-<id>`.
- `stake` takes tokens. `unstake` and `swapStake` take **shares**.
- `batchSwapStake(fromIds, toId)` moves each whole position.
- `claimRewards()` with no card claims every staked card, then withdraws ETH.

### `useCardData()`

`cardData.json`, loaded once. `invalidateCardData()` makes every user of it read again.

### `usePaletteExtractor`

Takes colors from uploaded art for the card's theme.

## Helpers in `lib/`

| File | Does |
|---|---|
| `walletConnect.ts` | Finds and connects MetaMask, Coinbase Wallet and Rabby |
| `scatterMint.ts` | Mint lists, prices, checks and simulation for Mumu Frens |
| `mainnet.ts` | Which mainnet RPC to use |
| `cardCategory.ts` | Combat, Consumable or Counter |
| `culledCards.ts` | Which removed cards the market hides |
| `media.ts` | Image paths |

## Not used by the site

`CogMenu`, `CogSidebar`, `CogDropdown`, `CogDonut`, `CogCardPreview` and `MumuMint` are still in the folder but nothing
opens them.
