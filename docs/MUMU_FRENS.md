# Mumu Frens

Two collections, both on **Ethereum mainnet**, minted through [Scatter](https://www.scatter.art/). These mints use real
ETH wherever you run the site, including on your own machine.

| | v1 | v2 |
|---|---|---|
| Page | `#mumu-v1` | `#mumu-v2` |
| Contract | [`0xC388…1567`](https://etherscan.io/address/0xC388e31d7a85F59a18E4D3bCE52f531F5ebA1567) | [`0x0B20…D1be`](https://etherscan.io/address/0x0B202E6232F976D5a78A731cD621b82199F3D1be) |
| On the page | Mint panel | Gallery of all 100, with search, and a mint panel |

## Minting

1. Connect a wallet and switch to Ethereum mainnet.
2. Choose a list. The panel shows the mint lists your wallet can use, with their prices.
3. Choose how many, up to 10 at a time.
4. Check the total in your wallet before you approve it.

Supply and prices are read live. If Scatter's API is down, the panel reads the contract directly.

Before your wallet opens, the site checks that the transaction goes to the right collection at the price shown, and
simulates it. If either check fails, nothing is sent.

## For developers

| What | Where |
|---|---|
| Mint panel, both collections | `cog-works/src/components/ScatterMintPanel.tsx` |
| Scatter API, checks and contract fallback | `cog-works/src/lib/scatterMint.ts` |
| v2 gallery | `cog-works/src/pages/MumuGallery.tsx` |
| Mainnet RPC | `VITE_MAINNET_RPC_URL`, default `https://ethereum.publicnode.com` |
| v2 PNG originals, 2048 × 2048 | `cog-works/masters/mumuFrensv2/` |

Use the PNG originals for any IPFS upload: the token metadata refers to `<id>.png`. The site itself serves WebP copies,
which `npm run thumbs` rebuilds.
