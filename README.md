# TᛉCᛉGᛉT

The TᛉCᛉGᛉT website and everything behind it: a steampunk cog hub that opens onto a card factory, a card-ownership
market, two NFT mints and a 3D arena game.

**Live site:** <https://tcgt-fe.vercel.app> · **Community:** <https://discord.gg/krcc3AUhaN>

## What's on the site

| Cog | Opens | What you do there | Guide |
|---|---|---|---|
| mumuFrens → v1 / v2 | `#mumu-v1`, `#mumu-v2` | Mint Mumu Frens on Ethereum mainnet, browse v2 | [Mumu Frens](docs/MUMU_FRENS.md) |
| Whirlpool → mint | `#whirlpool-mint` | Design a card and forge it: the card factory | [Card factory](docs/CARD_FACTORY.md) |
| Whirlpool → stake | `#whirlpool-stake` | Stake on a card. The biggest staker owns it | [Ownership](docs/OWNERSHIP.md) |
| Whirlpool → swap | `#whirlpool-swap` | Trade cards, buy WAVES, cash out | [Ownership](docs/OWNERSHIP.md) |
| ᛉ → controller | `/game/` | Fight a rival summoner in a generated arena | [Player guide](docs/gitbook/README.md) |
| ᛉ → book, GitHub | | Read the player guide, see the code | |
| ᛦ → controller | `/moba/` | Look around the 5v5 MOBA's three-lane map. No fights yet | [Map guide](cog-works/moba/README.md) |
| ᛦ → book, GitHub | | Read the MOBA's guide, see its code | |
| Connect Wallet | | MetaMask, Coinbase Wallet or Rabby | [Site guide](cog-works/README.md#wallets) |
| Effects | | Turn the medallions, lightning and twitch on or off | [Site guide](cog-works/README.md#effects) |

## What works where

| Part | Live site | Your machine |
|---|---|---|
| Hub, card browsing, v2 gallery | Yes | Yes |
| Arena game | Yes | Yes |
| Mumu Frens mints | Yes, real ETH on mainnet | Yes, **also real ETH on mainnet** |
| Forge, stake, swap, cash out | No. Pages show the card catalogue only | Yes, with the local chain running |

The Whirlpool contracts run only on a local Anvil chain. They are not deployed to a testnet or to mainnet, and they
have not had a professional audit. See [SECURITY.md](erc-1142/SECURITY.md).

## Run it

You need Node.js 20+ and npm. The full stack also needs [Foundry](https://getfoundry.sh/) and Python 3.

**Site and game only:**

```bash
cd cog-works
npm install
npm run dev
```

Open <http://localhost:5173>. The game is at <http://localhost:5173/game/>.

**Everything, with a local chain and all 69 cards minted:**

```bash
(cd cog-works && npm install)
(cd erc-1142/frontend && npm install)
cd erc-1142
bash launch-dev.sh
```

This tests and deploys the contracts to Anvil on `127.0.0.1:8545`, writes the new addresses into both frontends, mints
every card, then serves the site on :5174 and the internal contract UI on :5173. The site on :5174 is a static build.
**Forging needs the dev server**, so also run `npm run dev` in `cog-works` to use the card factory, and open the address it
prints.

Connect your wallet to `http://127.0.0.1:8545` (chain ID 31337) with one of Anvil's published test accounts. Those keys
are public: never send them anything real.

## What's in the repo

```
├── cog-works/          The website (React, Vite, TypeScript)
│   ├── src/            Hub, card factory, Whirlpool pages, Mumu mints
│   ├── game/           The arena game, built as a second page
│   ├── public/         Images, card data, game assets
│   └── masters/        Lossless originals, never deployed
├── erc-1142/           Whirlpool smart contracts (Foundry, Solidity 0.8.20)
└── docs/               Guides to each part of the site
```

## Checks

```bash
cd cog-works
npx tsc --noEmit -p .     # site types
npm run typecheck:game    # game types
npm run test:game         # game tests
npm run build             # both pages, into dist/

cd ../erc-1142
forge test                # 78 contract tests
```

## Docs

| Read this | For |
|---|---|
| [docs/CARD_FACTORY.md](docs/CARD_FACTORY.md) | Designing and forging a card |
| [docs/OWNERSHIP.md](docs/OWNERSHIP.md) | How you win, hold and lose a card, with real numbers |
| [docs/MUMU_FRENS.md](docs/MUMU_FRENS.md) | The v1 and v2 mints |
| [docs/gitbook/](docs/gitbook/README.md) | The player guide, in GitBook format |
| [docs/gitbook-moba/](docs/gitbook-moba/README.md) | The MOBA's guide, in GitBook format |
| [docs/GAME_GAPS.md](docs/GAME_GAPS.md) | What the game and its guide still need |
| [docs/KNOWN_ISSUES.md](docs/KNOWN_ISSUES.md) | What is unfinished or wrong today |
| [cog-works/game/README.md](cog-works/game/README.md) | Playing and building the game |
| [cog-works/bodyboard/README.md](cog-works/bodyboard/README.md) | The bodyboarding game |
| [cog-works/moba/README.md](cog-works/moba/README.md) | The MOBA's three-lane map, in progress |
| [cog-works/hub-world/README.md](cog-works/hub-world/README.md) | The open city where dead players of both games wait |
| [cog-works/README.md](cog-works/README.md) | Working on the site |
| [cog-works/docs/](cog-works/docs/) | Site architecture, components, changelog |
| [erc-1142/README.md](erc-1142/README.md) | The contracts |
| [erc-1142/docs/](erc-1142/docs/) | Contract architecture, mechanics, deployment, review |
| [PATCH_NOTES.md](PATCH_NOTES.md) | The contract audit-fix release |

## Credits

Made by Ben, with thanks to **BᛉNᛉ**, the Grok bot whose help and guidance shaped the site, its first audit and its contracts.

Built on [OpenZeppelin](https://openzeppelin.com/contracts/), [Foundry](https://getfoundry.sh/), [viem](https://viem.sh/),
[wagmi](https://wagmi.sh/), [three.js](https://threejs.org/) and [Rapier](https://rapier.rs/). Mumu Frens mint through
[Scatter](https://www.scatter.art/). Licensed under the [GNU General Public License, version 3](LICENSE).
