# The three-lane map

The ground for the 5v5 MOBA: two bases, three lanes, a river, jungle between the lanes, 11 towers and a core per team.
For now you can look around it, walk one of the arena's fighters over it and fall into its pits. Nothing fights here yet.
A fall, or the *Test a defeat* button, sends you to the [hub world](../hub-world/README.md) until you respawn.

From `cog-works/`:

```bash
npm run dev              # then open /moba/
npm run test:moba
npm run typecheck:moba
```

| Do this | To |
|---|---|
| Click or tap | Walk there, around walls, towers and pits |
| Click a pit | Walk to its edge and jump in |
| Drag, arrow keys or the minimap | Look around |
| Wheel or pinch | Zoom |
| Space | Go back to the fighter |
| Whole map, Lane paths | See it all from above, show the path for lane creatures |

![The whole map from above](docs/whole.webp)

![A fighter in the mid lane](docs/mid.webp)

![A fighter beside a pit](docs/pit.webp)

## Map data

`src/map/` has no graphics and imports nothing from outside its folder, so a server can load it.

```ts
import { THREE_LANE_MAP, WalkMap, lanePath, overVoid, standing } from './src/map';

const walk = new WalkMap(THREE_LANE_MAP);               // once per map
const solid = standing(THREE_LANE_MAP, destroyedIds);   // towers still in the way
walk.findPath(from, to, radius, solid);                 // waypoints around walls
walk.slide(from, to, radius, solid);                    // one step, stopped by walls but not by pits
overVoid(THREE_LANE_MAP, at);                           // true when nothing holds this unit up
lanePath(THREE_LANE_MAP, 'mid', 'red');                 // waypoints, own side first
```

- Distances are meters on flat ground, from -100 to 100. Blue is bottom left (-x, +z), red top right (+x, -z).
- Walkable ground is a list of wide lines and discs. The pits (`voids`) are cut out of ground
  and wall alike. Everything else is wall. The picture is traced from the same list.
- Only blue's share is written down. The ground is mirrored across the river and across mid; the towers are turned half a
  circle. The tests check that both teams get the same map.

## Design guesses

Nobody has play-tested these. They are marked `GUESS` in `src/map/threeLaneMap.ts` and `src/view/`.

- **Size:** 200 m across. At the arena's walking speed a fighter reaches the middle of mid in about 17 s and the top or
  bottom corner in about 22 s.
- **Widths:** lanes and river 14 m, jungle paths 7 m, clearings 16 m.
- **Towers:** three per lane and two at the core. There are no inhibitors.
- **Jungle:** three clearings in each quarter, the same on both sides of mid, and two wide spots in the river.
- **Pits:** 12, the same in every quarter: on the side lanes' outer edge, beside mid between the outer and inner towers, and
  beside both ends of the river. Each takes 1.5 m of the path. Walkers go around them; a push carries a unit in.
- **Flat ground:** no height differences, bushes or fog of war.
- **Stand-ins:** the lightning totem is the tower and the fire orb is the core, tinted per team. Ground and walls use the
  Abyss Tide, Brass Foundry and Coral Shoal textures.
