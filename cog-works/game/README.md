# The arena game

Two summoners, one generated arena, first to three rounds. Play it at [`/game/`](https://tcgt-fe.vercel.app/game/), or
from the hub: **ᛉ → controller**. You fight a computer rival.

## A match

1. Pick your fighter, your two spells and a map. Fighters: Pepe, Mumu, Dark Mage, Water Wizard.
2. Spend mana on spells, wards and summons. You start with 35 and regain 0.65 a second.
3. Bring the rival's 100 HP to zero to take the round. Three rounds win the match. Falling off the map loses the round.
4. If you lose a round, you roam the [hub world](../hub-world/README.md) for 12 s before the next one. Enter goes back early.

Maps are generated from a seed in one of four looks: Abyss Tide, Brass Foundry, Coral Shoal and Obsidian Rift. The same
seed gives the same map. `?seed=` in the address sets it.

### Spells

| Spell | Element | Mana | Cooldown | Cast |
|---|---|---|---|---|
| Fireball | Fire | 2.5 | 1.5 s | Hold to charge |
| Water Pool | Water | 3 | 6 s | Hold to channel |
| Raincloud | Electric | 3 | 5 s | Hold to channel |
| Tornado | Air | 3.5 | 7 s | Hold to channel |
| Gravestone | Death | 4 | 10 s | Hold to channel |
| Void Portal | Void | 4 | 9 s | Instant |

**Ward** turns mana into protection while you hold it: 1 mana per charge, up to 10. **Summoning** takes a short channel,
then your card fights for you. Zombie is the only card that can be summoned so far.

### Keyboard and mouse

| Key | Does |
|---|---|
| W A S D | Move |
| Mouse or arrow keys | Look |
| Space | Jump |
| Shift, or double-tap a direction | Dodge |
| X | Crouch |
| F | Melee |
| Q, E | Your two spells |
| R | Ward |
| 1, 2, 3 | Summon the card in that slot |
| P | Pause |

Movement, jump, dodge, crouch, melee and look keys can be changed. The choices are kept in a cookie.

### Phone and tablet

Landscape only. The left stick moves and the right stick looks. Ward and your three cards sit around the left stick;
crouch, melee, dodge and jump around the right. One spell sits on the inner side of each. Tap a card to summon it.
Matches run fullscreen where the browser allows it, and leave fullscreen on pause.

`?touch=1` shows the touch controls on a computer.

## Working on it

From `cog-works/`:

```bash
npm run dev              # /game/
npm run typecheck:game
npm run test:game
npm run build            # builds the site and the game
```

| Where | What |
|---|---|
| `game/src/app/` | Session, match flow, preloading |
| `game/src/match/`, `combat/` | Rounds, health, mana, damage, melee, ward |
| `game/src/ability/`, `field/` | Spells and what they leave on the ground |
| `game/src/ritual/`, `summon/`, `hand/` | Cards, summoning, summoned creatures |
| `game/src/world/` | Map generation, collision, palettes |
| `game/src/input/` | Keys, mouse, touch |
| `game/src/ui/` | Character select, HUD, touch buttons, pause |
| `game/src/data/feel.ts` | Tuning numbers: speed, health, mana, rounds |
| `public/game/data/` | Fighters, spells, cards, summon models |
| `public/game/` | Models, textures and effects, loaded from `/game/...` |

**Make a card playable:** add its model under `public/game/models/`, and an entry for it in
`public/game/data/summonModels.json`. Cards without a model are skipped.

**Map textures** are WebP copies. The lossless originals are in the TCGT-GL repo under `public/images/map-palettes/`.
Re-encode from those.

`?perf=1` records frame timings.

## Where it came from

Imported from TCGT-GL at v0.41.1 with only the code and assets the game loads. The lab pages, generation scripts and
source models stay there. The Air Elemental model was left out because it is not canon. Gear has left the
arena and is kept for a separate mode.

See the [changelog](CHANGELOG.md) and [known issues](../../docs/KNOWN_ISSUES.md).
