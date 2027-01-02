# Combat core

The fighting rules of the 5v5 MOBA: any number of units on two teams, without graphics. It runs the same in a browser
and in Node. From `cog-works/`: `npm run test:moba`, `npm run typecheck:moba`.

```ts
import { CHAMPION, CREATURES, createSimulation } from './combat';

const sim = createSimulation({ seed: 42, resolveMove }); // resolveMove: the map's walls, optional
const hero = sim.spawn({ team: 'blue', kind: 'champion', type: 'pepe', stats: CHAMPION, x: -80, z: 80 });
sim.spawn({ team: 'red', kind: 'creature', type: 'zombie', stats: CREATURES.zombie, x: 80, z: -80, path: lane });

const events = sim.step([{ type: 'move', unit: hero, x: 0, z: 0 }]); // 1/30 second
```

- **Same result every run:** the same seed and the same calls in the same order give the same match. `hash()` compares two
  machines; `snapshot()` and `restoreSimulation()` carry a match over, including as JSON.
- **Order of a step:** commands, then every unit decides, moves and strikes, then burns, regeneration and expiry. All units
  decide before any acts, so neither team gains from being listed first.
- **Inside this folder,** use only the `Math` functions that the test allows. Browsers may round `hypot`, `sin` and `atan2`
  differently. This holds for `resolveMove` too.

## Different from the arena on purpose

| Arena | Here |
|---|---|
| A dodge doesn't prevent damage | It avoids attacks and abilities, not burns |
| Gravestone Zombies get a ×4 meant for weak cards | One damage number per unit, no later multiplier |
| Only the player's ward breaks when hit | Both teams follow the same code |
| Curse doesn't raise melee and summon damage | It raises every attack and ability |
| One effect of each kind per target | Burns from different sources add up; otherwise the strongest counts |
| A defeat is reported again on every later hit | A unit dies once, and the killer is known |

## Not here yet

Spells, projectiles, respawn timers, gold and experience. Units pass through each other. Attacks land at once.
