# Card Summoner (the game)

Served at `/game/` as a second page of the Cog Works Vite app. Launch it from the hero wheel: **Game → ᛉ**.

| Path | What it is |
|------|------------|
| `game/index.html`, `game/src/` | Page and source |
| `public/game/` | Models, textures, VFX and JSON, all loaded from `/game/...` URLs |

From `cog-works/`:

```bash
npm run dev              # Cog Works at /, game at /game/
npm run build            # builds both pages
npm run test:game
npm run typecheck:game
```

Imported from the TCGT-GL repo at v0.41.1. Only code and assets the shipped game loads were brought over.
The dungeon and hybrid lab pages, asset-generation scripts, source models, knowledge graph and git history
stay in TCGT-GL.

Acolyte, Imp and Air Elemental are not playable: their models are non-canon and were left out. A card
becomes playable when its slug has an entry in `public/game/data/summonModels.json`.

Map textures in `public/game/images/map-palettes/` are WebP (quality 86, full resolution). The lossless PNG
masters are in TCGT-GL under `public/images/map-palettes/`; re-encode from those, not from the WebP files.
