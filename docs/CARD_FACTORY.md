# Card factory

`#whirlpool-mint` is where cards are designed and forged. Pick a part, fill in its form, and the preview updates as you
type.

> Forging works only on your own machine, with the dev server and the local chain running. On the live site you can
> design and preview a card, but not forge it.

## The four parts

| Part | Fields |
|---|---|
| **Identity** | Name, subtitle, type (Creature, Spell, Artifact, Enchantment, Land, Hero, Token), level 1–20 |
| **Artwork** | Card image, and a color palette taken from it |
| **Stats** | HP 1–20, attack 0–15, defense 0–15, mana 0–10, crit 0–25% |
| **Flavor** | Move name, flavor text, artist, rarity |

Subtitle, move name and artist are optional. Dice buttons fill in a random value, and **Randomize All Stats** rolls every
stat at once. **Extract
Colors** reads the uploaded image and themes the card to match.

Cards are 5:7. The art window is close to 16:9 (305.5 × 172.8 at the card's native size), so wide images crop best.

## Forging

Forging costs **0.05 ETH** (test ETH, on the local chain). Two things happen, in this order:

1. The dev server saves the card to `public/data/cardData.json` and writes its metadata file. A name that is already
   taken is refused here, before you pay. Uploads are limited to 10 MB.
2. Your wallet sends `createCard` to the Whirlpool router.

If you reject the transaction in step 2, the card stays in `cardData.json` without existing on-chain. Remove it by hand
before trying the same name again.

## What you get

Each card gets its own token with a fixed supply of 10,000,000, and mints 2,000 WAVES.

| | Card tokens | WAVES | WAVES, first card ever |
|---|---|---|---|
| Trading pool | 7,500,000 (75%) | 500 | 375 |
| You | 2,000,000 (20%), already staked | 1,500 | 1,125 |
| Protocol | 500,000 (5%) | | |
| WETH pool seed | | | 500 |

Your 2,000,000 tokens are staked in the same transaction, so you own the card from the start. You do not own it for
good: see [Ownership](OWNERSHIP.md).

The 0.05 ETH goes to everyone with a stake, across all cards and the WETH pool.

## Limits

- 5,000 cards in total, ever.
- Names are unique, ignoring upper and lower case.
- A card cannot be edited or deleted on-chain.

## For developers

| What | Where |
|---|---|
| Page and forge flow | `cog-works/src/pages/MintPage.tsx` |
| Parts, fields and ranges | `CARD_PARTS` in `cog-works/src/marketplace/editor/types.ts` |
| Part picker and forms | `cog-works/src/components/CogPartSelector.tsx`, `CogPartEditor.tsx` |
| `POST /api/mint-card` (dev server only) | `cardMintApi()` in `cog-works/vite.config.ts` |
| On-chain creation | `createCard` in `erc-1142/src/WhirlpoolRouter.sol` |
