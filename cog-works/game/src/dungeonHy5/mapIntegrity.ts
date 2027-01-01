/**
 * Whole-map integrity: every connector must be walkable end to end.
 *
 * Floors at slightly different heights may share plan space only when a fighter
 * fits between them. Anything closer either cuts across a corridor at body
 * height or forms a step, so the layout is rejected and its corridors rerouted
 * (see generate.ts). Walls are handled by liveWalls, with the same headroom.
 */
import {
  COPLANAR_JOIN_M,
  CORRIDOR_Y_HW_SLACK,
  FLOOR_H,
  MAX_WALK_SLOPE_DEG,
} from './config';
import { pointInPoly } from './geom2';
import { corridorFloorYAt } from './path';
import { maxFreeRunEdgePitchDeg } from './path/grade';
import type { CorridorPath, PathStation } from './path/types';
import type { Hy5Dungeon, Pt, Room } from './types';
import { isCorridor, isOpen } from './types';

/** Clear height a fighter needs over a walk surface (1.7 m body plus margin). */
export const CONNECTOR_HEADROOM_M = 2.2;

/** Width samples across a corridor, as a fraction of its half width. */
const LANES = [-0.95, -0.6, -0.3, 0, 0.3, 0.6, 0.95] as const;

export type MapFault = {
  kind: 'blocked' | 'steep' | 'unreachable';
  /** Corridor at fault, or the room that cannot be reached. */
  id: number;
  /** Surface in the way (blocked only). */
  by?: number;
};

/** True when a floor at otherY leaves no room to walk over or under one at y. */
export function floorsConflict(y: number, otherY: number): boolean {
  const gap = Math.abs(otherY - y);
  return gap >= COPLANAR_JOIN_M && gap < CONNECTOR_HEADROOM_M + FLOOR_H;
}

type Cross = Pick<PathStation, 'c' | 'L' | 'R' | 'y'>;

/** Stations are about a body length apart; look halfway between them as well. */
function* withMidpoints(stations: readonly PathStation[]): Iterable<Cross> {
  const mid = (a: Pt, b: Pt): Pt => ({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 });
  for (let i = 0; i < stations.length; i++) {
    const a = stations[i]!;
    yield a;
    const b = stations[i + 1];
    if (!b) continue;
    yield {
      c: mid(a.c, b.c),
      L: mid(a.L, b.L),
      R: mid(a.R, b.R),
      y: (a.y + b.y) / 2,
    };
  }
}

type PlanBox = { x0: number; x1: number; z0: number; z1: number };

function planBox(path: CorridorPath): PlanBox {
  const b = { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity };
  for (const { c } of path.stations) {
    b.x0 = Math.min(b.x0, c.x - path.hw);
    b.x1 = Math.max(b.x1, c.x + path.hw);
    b.z0 = Math.min(b.z0, c.z - path.hw);
    b.z1 = Math.max(b.z1, c.z + path.hw);
  }
  return b;
}

function boxesMeet(a: PlanBox, b: PlanBox): boolean {
  return a.x0 <= b.x1 && b.x0 <= a.x1 && a.z0 <= b.z1 && b.z0 <= a.z1;
}

/**
 * Pads and corridors that cut into a corridor's walking space.
 * @param yScale world meters per unit of Y, for checks made before world scale.
 */
export function corridorBlockers(
  path: CorridorPath,
  pads: readonly Pick<Room, 'id' | 'y' | 'outline'>[],
  others: Iterable<readonly [number, CorridorPath]>,
  yScale = 1
): Set<number> {
  const blockers = new Set<number>();
  const box = planBox(path);
  const rest = [...others].filter(([, o]) => boxesMeet(box, planBox(o)));
  for (const S of withMidpoints(path.stations)) {
    const y = S.y * yScale;
    const nearPads = pads.filter((p) => floorsConflict(y, p.y * yScale));
    for (const lane of LANES) {
      const edge = lane < 0 ? S.L : S.R;
      const k = Math.abs(lane);
      const x = S.c.x + (edge.x - S.c.x) * k;
      const z = S.c.z + (edge.z - S.c.z) * k;
      for (const pad of nearPads) {
        if (!blockers.has(pad.id) && pointInPoly(x, z, pad.outline)) {
          blockers.add(pad.id);
        }
      }
      for (const [id, other] of rest) {
        if (blockers.has(id)) continue;
        const otherY = corridorFloorYAt(other, x, z, CORRIDOR_Y_HW_SLACK);
        if (otherY != null && floorsConflict(y, otherY * yScale)) {
          blockers.add(id);
        }
      }
    }
  }
  return blockers;
}

/** Ids of rooms with no walkable route from the first open room. */
export function unreachableRooms(rooms: readonly Room[]): number[] {
  const open = rooms.filter(isOpen);
  if (open.length === 0) return [];
  const next = new Map<number, number[]>();
  const join = (a: number, b: number) => {
    const list = next.get(a);
    if (list) list.push(b);
    else next.set(a, [b]);
  };
  for (const c of rooms) {
    if (!isCorridor(c) || c.linkA == null || c.linkB == null) continue;
    join(c.linkA, c.linkB);
    join(c.linkB, c.linkA);
  }
  const seen = new Set<number>([open[0]!.id]);
  const queue = [open[0]!.id];
  while (queue.length) {
    for (const id of next.get(queue.pop()!) ?? []) {
      if (seen.has(id)) continue;
      seen.add(id);
      queue.push(id);
    }
  }
  return open.filter((r) => !seen.has(r.id)).map((r) => r.id);
}

/** Every reason the map cannot be walked end to end. Empty means it is sound. */
export function findMapFaults(d: Hy5Dungeon): MapFault[] {
  const faults: MapFault[] = unreachableRooms(d.rooms).map((id) => ({
    kind: 'unreachable',
    id,
  }));
  const pads = d.rooms.filter((r) => isOpen(r) && r.outline.length >= 3);
  const paths = [...(d.paths ?? [])];
  for (const [id, path] of paths) {
    const others = paths.filter(([otherId]) => otherId !== id);
    for (const by of corridorBlockers(path, pads, others)) {
      faults.push({ kind: 'blocked', id, by });
    }
    // Whole path: a climb squeezed between two stations sits outside the grade band
    const pitch = maxFreeRunEdgePitchDeg(path.stations, 0, 1);
    if (pitch > MAX_WALK_SLOPE_DEG) faults.push({ kind: 'steep', id });
  }
  return faults;
}
