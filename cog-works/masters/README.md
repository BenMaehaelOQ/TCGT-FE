# Masters

Lossless originals. They stay out of `public/` because everything in there is deployed.

- `mumuFrensv2/` holds the 100 PNGs (2048x2048) for Mumu Frens v2. Use these, not the WebP copies, for the
  IPFS upload: the token metadata refers to `<id>.png`.

`npm run thumbs` generates the site's WebP copies from them.
- `logos/logo-sheet.jpeg` is the sheet of ten gold logos, made with Google's Nano Banana. The site uses the round 256 px
  cut-outs in `public/icons/logos/`, in the same order: wallet, game, algiz, identity, artwork, stats, flavor, dice,
  palette, forge.
- `logos/yr.png` is the ᛦ medallion, made to match the sheet: disc and gears from its art, with a newly drawn rune.
