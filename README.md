# Cog Works Workspace (cog-works + erc-1142)

This folder combines two projects that depend on each other:

| Folder | What it is |
|--------|------------|
| `cog-works/` | The main React + Vite frontend: the steampunk "cog" navigation, the Whirlpool staking dashboard, swap/cash-out pages, the card mint editor, and the Mumu Frens v2 gallery. |
| `cog-works/game/` | The Card Summoner game, served at `/game/` and launched from the hero wheel (**Game → ᛉ**). See [its README](cog-works/game/README.md). |
| `erc-1142/` | The Whirlpool smart contracts (Foundry / Solidity 0.8.20), their deploy and mint scripts, and a small internal `frontend/`. |

## Layout

`cog-works` is self-contained: the card-editor files it used to import from `erc-1142/marketplace` (`types.ts`, `CardPreview.tsx`, `card-preview.css`) now live in `cog-works/src/marketplace/editor/`. The broken standalone `erc-1142/marketplace/` app was removed.

```
cog-works-workspace/
├── README.md          ← you are here
├── PATCH_NOTES.md     ← audit fixes in this release
├── cog-works/
│   └── src/marketplace/editor/   ← card editor types + CardPreview
└── erc-1142/
```

Keeping the two folders side by side is still convenient, because `erc-1142/launch-dev.sh` writes deployed addresses into both frontends and mints cards from `cog-works/public/data/cardData.json`.

See [PATCH_NOTES.md](PATCH_NOTES.md) for everything changed in this release.

## Prerequisites

- Node.js 20+ and npm
- [Foundry](https://getfoundry.sh/) (`forge`, `anvil`, `cast`) for the contracts and the local chain
- Python 3 (used by `erc-1142/scripts/generate-metadata.py`)
- MetaMask or another browser wallet, for interacting with the app

## Run locally

### 1. Frontend only (no chain)

The UI loads, but on-chain data stays empty until Anvil is running.

```bash
cd cog-works-workspace/cog-works
npm install
cp .env.example .env.local   # optional
npm run dev                  # Vite default port: http://localhost:5173
```

### 2. Full stack (Anvil + contracts + 292 cards + frontends)

```bash
cd cog-works-workspace/cog-works && npm install && cd ..
cd erc-1142
bash launch-dev.sh
```

`launch-dev.sh` does the following:

1. Runs `forge test`.
2. Starts Anvil on `127.0.0.1:8545` (chain ID 31337).
3. Deploys the Option B contracts with `script/LocalDeploy.s.sol`.
4. Writes the deployed addresses into `erc-1142/frontend/src/contracts.ts` and `cog-works/src/contracts/erc1142.ts`.
5. Generates metadata and mints all 292 cards from `cog-works/public/data/cardData.json`.
6. Builds and statically serves the internal frontend on :5173 and cog-works on :5174.

Then connect your wallet to `http://127.0.0.1:8545` (chain ID 31337) and import one of Anvil's well-known **local test accounts**. Those keys are public and only safe on a local chain.

This copy of the scripts finds `cog-works` as the sibling folder of `erc-1142`, so it no longer depends on `~/Projects/...`.

Manual alternative:

```bash
cd erc-1142
anvil --code-size-limit 50000 &
forge script script/LocalDeploy.s.sol --tc LocalDeployScript --rpc-url http://127.0.0.1:8545 --broadcast
# copy the printed addresses into cog-works/src/contracts/erc1142.ts
bash scripts/mint-all-cards.sh <ROUTER_ADDRESS>
cd ../cog-works && npm run dev
```

### 3. Contract tests

```bash
cd erc-1142
forge build
forge test        # 59 tests, all passing as of this packaging
```

### 4. Production build of cog-works

```bash
cd cog-works
npm run build     # outputs dist/
npm run preview
```

## Environment variables

`cog-works/.env.example` lists the optional variables:

- `VITE_ANVIL_RPC_URL`: override the local Anvil RPC URL.
- `VITE_*_ADDRESS`: optional contract address overrides (`VITE_WHIRLPOOL_ADDRESS`, `VITE_CARD_STAKING_ADDRESS`, `VITE_WAVES_ADDRESS`, `VITE_BIDNFT_ADDRESS`, `VITE_WETH_ADDRESS`, `VITE_SURFSWAP_ADDRESS`, `VITE_ROUTER_ADDRESS`, `VITE_WETH_POOL_ADDRESS`, `VITE_GLOBAL_REWARDS_ADDRESS`).
- `VITE_PINATA_JWT`: Pinata JWT. The hardcoded Pinata JWT that used to be in `cog-works/src/pages/MintPage.tsx` has been removed and replaced with `import.meta.env.VITE_PINATA_JWT || ''`. The helper that reads it, `uploadMetadataToIPFS()`, is currently unused. Remember that any `VITE_` variable is bundled into the browser build, so use only a scoped key.

Because a `VITE_` value ships to every visitor's browser, the safest setup is to keep the Pinata key on a small backend or serverless proxy. Revoke the previously exposed JWT in the Pinata dashboard if you have not already.

## Known issues to be aware of

- `cog-works` `npm audit` still reports moderate advisories in `node-vibrant` → `@jimp/*` → `file-type`. The only fix npm offers is a breaking downgrade to `node-vibrant@3.1.6`, so it was left as is.
- Audit findings #5 (`CardStaking.cardStakers` unbounded growth) and #6 (`GlobalRewards.distributeMintFee` when `totalGlobalWeight == 0`) are now fixed: stakers are removed from `cardStakers` with swap-and-pop once their shares reach 0, and `distributeMintFee()` reverts when `totalGlobalWeight == 0`. See [PATCH_NOTES.md](PATCH_NOTES.md).
- Contract addresses in both frontends default to local Anvil addresses and can be overridden with `VITE_*_ADDRESS` env vars. There is no testnet or mainnet deployment configured.
- See `erc-1142/SECURITY.md` and `erc-1142/docs/REVIEW.md` for contract security status. The contracts have not had a professional audit.

## Push to GitHub (BenMaehaelOQ)

`cog-works/public/images` is about 914 MB, and some single files are large, so use Git rather than the GitHub web upload (25 MB limit). Consider Git LFS for the images.

```bash
cd cog-works-workspace
git init
git add .
git commit -m "Import cog-works + erc-1142 combined workspace"

# Create an empty repo at https://github.com/BenMaehaelOQ/cog-works-workspace first
git remote add origin https://github.com/BenMaehaelOQ/cog-works-workspace.git
git branch -M main
git push -u origin main
```

To publish the two projects as separate repos instead, run `git init` inside each folder and push them to `https://github.com/BenMaehaelOQ/cog-works` and `https://github.com/BenMaehaelOQ/erc-1142`. Keep them cloned side by side.

## Documentation

- `cog-works/README.md`, `cog-works/docs/`, `cog-works/AUDIT_REPORT.md`
- `erc-1142/README.md`, `erc-1142/docs/`, `erc-1142/SECURITY.md`
