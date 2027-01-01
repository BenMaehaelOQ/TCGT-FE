/**
 * Runs the real fighter body up and down every ramp. Checking the map's shape is
 * not enough: a ramp can be open and solid while the movement code sinks into it
 * or catches on a wall below.
 */
import { beforeAll, expect, it } from 'vitest';
import { FighterBody } from '../actor/FighterBody';
import { emptyMoveIntent } from '../actor/MoveIntent';
import { generateDungeon } from '../world/DungeonGenerator';
import { initMeshCollision } from '../world/meshCollision';
import { buildArenaMesh, disposeArenaMesh } from '../world/shellBuild';
import { corridorFloorYAt, type CorridorPath } from './path';
import type { Hy5ShipMap } from './ship';

beforeAll(async () => {
  await initMeshCollision();
});

/** Returns what went wrong on the way, or null when the far end is reached. */
function run(
  map: Hy5ShipMap,
  path: CorridorPath,
  forward: boolean,
  lane: number,
  dt: number
): string | null {
  const stations = forward ? path.stations : [...path.stations].reverse();
  const points = stations.slice(1, -1).map((s) => ({
    x: s.c.x + (s.L.x - s.c.x) * lane,
    y: s.y,
    z: s.c.z + (s.L.z - s.c.z) * lane,
  }));
  const body = new FighterBody({ dungeon: map });
  body.respawnAt(points[0]!);
  let goal = 1;
  let still = 0;
  while (goal < points.length) {
    const to = points[goal]!;
    const dx = to.x - body.position.x;
    const dz = to.z - body.position.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.5) {
      goal++;
      still = 0;
      continue;
    }
    const { x, z } = body.position;
    body.update(dt, {
      ...emptyMoveIntent(),
      wishX: dx / dist,
      wishZ: dz / dist,
      sprintHeld: true,
    });
    const floor = corridorFloorYAt(path, body.position.x, body.position.z);
    if (floor != null && Math.abs(body.position.y - floor) > 0.2) {
      return `${(body.position.y - floor).toFixed(2)} m off the floor at point ${goal}`;
    }
    const moved = Math.hypot(body.position.x - x, body.position.z - z);
    still = moved < 0.01 ? still + 1 : 0;
    if (still > 40) return `stuck at point ${goal}`;
  }
  return null;
}

it('a fighter can run every ramp without sinking or sticking', () => {
  const problems: string[] = [];
  // 2185027118 was reported from play; the next four each caught a separate bug
  for (const seed of [2185027118, 6, 20, 34, 43, 1, 2, 3]) {
    const map = generateDungeon(seed) as Hy5ShipMap;
    const arena = buildArenaMesh(map);
    for (const [id, path] of map.hy5.paths!) {
      const first = path.stations[0]!.y;
      if (path.stations.every((s) => Math.abs(s.y - first) < 0.1)) continue;
      for (const forward of [true, false]) {
        for (const lane of [-0.5, 0, 0.5]) {
          for (const fps of [60, 20]) {
            const problem = run(map, path, forward, lane, 1 / fps);
            if (!problem) continue;
            problems.push(`seed ${seed} ramp ${id} lane ${lane} ${fps} fps: ${problem}`);
          }
        }
      }
    }
    disposeArenaMesh(arena);
  }
  expect(problems).toEqual([]);
}, 120_000);
