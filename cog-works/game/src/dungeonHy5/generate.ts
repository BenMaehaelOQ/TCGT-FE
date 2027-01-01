/**
 * Hy5 generate: hy4 corridor-first IR + single-path geometry rebuild + world scale.
 * Mesh (union walls) is separate — present/build.
 *
 * Hy4 already filled outlines during IR gen; hy5 rebuilds corridor outlines
 * from the once-baked densify path in applySinglePathGeometry (stores d.paths),
 * then applies anisotropic plan/height scale so floors/corridors are wide
 * without stretching story rise. Hy4 standalone is unaffected.
 */
import { generateHy4Dungeon } from '../dungeonHy4/generate';
import type { GenOpts } from '../dungeonHy4/generate';
import {
  HY5_BASE_CELL,
  HY5_H,
  HY5_W,
  HY5_XZ_SCALE,
  HY5_Y_SCALE,
  MAX_WALK_SLOPE_DEG,
} from './config';
import { corridorBlockers, findMapFaults } from './mapIntegrity';
import {
  applySinglePathGeometry,
  buildCorridorPath,
  snapFreeRimsPastOutlines,
  type CorridorPath,
} from './path';
import { maxFreeRunEdgePitchDeg } from './path/grade';
import { applyHy5WorldScale } from './scale';
import type { Hy5Dungeon, Room } from './types';
import { isCorridor, isOpen } from './types';

export type { GenOpts };

/** Corridor layouts to try for one set of rooms before moving the rooms too. */
const LINKS_PER_ROOMS = 4;
/** Layouts to try for one seed before settling for the best. */
const MAX_LAYOUTS = 40;

/** Ramps are checked before world scale; this is the same limit at that scale. */
const MAX_UNIT_PITCH_DEG =
  (Math.atan(
    (Math.tan((MAX_WALK_SLOPE_DEG * Math.PI) / 180) * HY5_XZ_SCALE) /
      HY5_Y_SCALE
  ) *
    180) /
  Math.PI;

/** Bake each candidate ramp for real and refuse it unless it can be walked. */
function rampChecker(): NonNullable<GenOpts['acceptRamp']> {
  const baked = new Map<number, CorridorPath | null>();
  const bake = (c: Room, pads: readonly Room[]): CorridorPath | null => {
    const copy: Room = {
      ...c,
      spine: c.spine && {
        ...c.spine,
        waypoints: c.spine.waypoints.map((p) => ({ ...p })),
      },
    };
    const d = {
      width: HY5_W,
      height: HY5_H,
      cellSize: HY5_BASE_CELL,
      rooms: [...pads, copy],
    };
    snapFreeRimsPastOutlines(d);
    return buildCorridorPath(copy, d);
  };

  return (ramp, placed) => {
    const pads = placed.filter(isOpen);
    const path = bake(ramp, pads);
    if (!path) return false;
    const pitch = maxFreeRunEdgePitchDeg(path.stations, 0, 1);
    if (pitch > MAX_UNIT_PITCH_DEG) return false;
    const others: [number, CorridorPath][] = [];
    for (const c of placed) {
      if (!isCorridor(c)) continue;
      if (!baked.has(c.id)) baked.set(c.id, bake(c, pads));
      const other = baked.get(c.id);
      if (other) others.push([c.id, other]);
    }
    return corridorBlockers(path, pads, others, HY5_Y_SCALE).size === 0;
  };
}

function layOut(seed: number, opts: GenOpts | undefined, attempt: number) {
  const d = generateHy4Dungeon(seed, {
    ...opts,
    linkAttempt: attempt % LINKS_PER_ROOMS,
    roomAttempt: Math.floor(attempt / LINKS_PER_ROOMS),
    acceptRamp: rampChecker(),
  }) as Hy5Dungeon;
  // Sole densify bake for corridors → d.paths + outline/Y lockstep
  applySinglePathGeometry(d);
  // Plan wider than heights; densify stays in unit space before this
  applyHy5WorldScale(d, { xz: HY5_XZ_SCALE, y: HY5_Y_SCALE });
  return { d, faults: findMapFaults(d).length };
}

export function generateHy5Dungeon(
  seed: number,
  opts?: GenOpts
): Hy5Dungeon {
  // Deterministic per seed: both players search the same layouts in the same order
  let best = layOut(seed, opts, 0);
  for (let i = 1; i < MAX_LAYOUTS && best.faults > 0; i++) {
    const next = layOut(seed, opts, i);
    if (next.faults < best.faults) best = next;
  }
  const d = best.d;
  const s = d.stats;
  d.meta =
    `hy5 · single-deck · xz×${HY5_XZ_SCALE} y×${HY5_Y_SCALE} · ` +
    `stories ${d.stories.length} · open ${s.open} · corridors ${s.corridors} · ` +
    `sloped ${s.sloped} · seed ${d.seed}`;
  return d;
}
