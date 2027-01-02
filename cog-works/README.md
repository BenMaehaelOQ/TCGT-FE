# Cog Works: the TᛉCᛉGᛉT site

React 19, Vite, TypeScript, framer-motion, wagmi and viem. Two pages are built from this folder: the site at `/` and the
[arena game](game/README.md) at `/game/`.

New here? Start with the [main README](../README.md).

```bash
npm install
npm run dev        # http://localhost:5173, game at /game/
```

| Command | Does |
|---|---|
| `npm run dev` | Dev server, including the card factory's save endpoint |
| `npm run build` | Builds both pages into `dist/` |
| `npm run preview` | Serves `dist/` |
| `npm run thumbs` | Rebuilds the WebP images. Needs ffmpeg with libwebp |
| `npx tsc --noEmit -p .` | Type-checks the site |
| `npm run typecheck:game` | Type-checks the game |
| `npm run test:game` | Runs the game tests. The site has no tests of its own |

## Getting around

The hub fills the first screen. Click the middle cog to open the ring, a cog to open its options, and an option to go
there. Pages slide up over the hub, which never moves. To go back, scroll up or use the browser's back button.

| Address | Page |
|---|---|
| `#hero` | The hub |
| `#mumu-v1` | Mumu Frens v1 mint |
| `#mumu-v2` | Mumu Frens v2 gallery and mint |
| `#whirlpool-mint` | Card factory |
| `#whirlpool-stake` | Staking |
| `#whirlpool-stake?card=<name>` | Staking, with one card open |
| `#whirlpool-swap` | Swap market |
| `/game/` | The game |
| `/hub-world/` | The [hub world](hub-world/README.md), opened from **island → road**. `?at=shop` starts in the card shop, `?at=barrel` in bodyboarding |
| `/bodyboard/` | The [bodyboarding game](bodyboard/README.md), also opened from the whirlpool in the [hub world](hub-world/README.md) |
| `/moba/` | The MOBA's [three-lane map](moba/README.md), in progress, opened from **ᛦ → controller** |

Back and forward work as usual.

### Effects

The Effects cog switches three things: the art **medallions**, the **lightning** that arcs from their fingertips, and the
**twitch**. Choices are saved in the browser. Visitors who ask for reduced motion start with
lightning and twitch off.

### Wallets

MetaMask, Coinbase Wallet and Rabby. On a phone, MetaMask and Coinbase Wallet open the site inside their own app.

## Cards

The deck is 69 cards in `public/data/cardData.json`: 67 Combat and 2 Consumable. A third category, Counter, is ready
but empty. Metadata for each card is in `public/data/metadata/`.

| Field | Holds |
|---|---|
| `name`, `subtitle`, `type`, `level`, `artist`, `rarity`, `flavorText` | Text on the card |
| `image` | Path under `public/` |
| `category` | `Combat`, `Consumable` or `Counter`, used by the filters |
| `stats` | `attack` and `defense` |
| `hp`, `manaCost`, `crit` | The three orbs: `value`, `color`, `textColor` |
| `theme` | Colors for each part of the card |
| `token_id` | Catalogue number, used for sorting. The on-chain number is the order of minting |

**Removing a card.** Delete it from `cardData.json` and its metadata. The staking and swap pages show only cards in that
file, so a card that is still on an older chain disappears from both. A holder can't unstake or sell it on the site.

## Settings

All optional. Copy `.env.example` to `.env.local`.

| Variable | Does |
|---|---|
| `VITE_ANVIL_RPC_URL` | Local chain address. Default: port 8545 on the page's host |
| `VITE_MAINNET_RPC_URL` | Mainnet address for Mumu Frens. Default: `https://ethereum.publicnode.com` |
| `VITE_*_ADDRESS` | Overrides for the nine contract addresses |
| `VITE_PINATA_JWT` | Read only by an unused upload helper |

Every `VITE_` value ships to every visitor's browser. Never put a secret in one.

## Deploying

`npm run build` makes a static site, so any static host works. `vercel.json` sets caching. Card forging is missing from a
deployed build, because its save endpoint exists only in the dev server.

Everything in `public/` is deployed. Put originals the site does not load in `masters/`.

## More

- [Architecture](docs/ARCHITECTURE.md)
- [Components and hooks](docs/COMPONENTS.md)
- [Changelog](docs/CHANGELOG.md)
- [Known issues](../docs/KNOWN_ISSUES.md)
- [2026-07 frontend audit](AUDIT_REPORT.md), kept as a record
