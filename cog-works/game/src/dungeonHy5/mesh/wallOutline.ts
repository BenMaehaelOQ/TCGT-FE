/**
 * Where walls stand, decided from the whole map instead of floor by floor.
 *
 * 1. Floors that meet at the same height count as one floor. Each rim is cut
 *    exactly where it enters another floor, so only the outside of the merged
 *    shape is left and a doorway is as wide as its corridor.
 * 2. Walls reach up or down to rooms only. Under a level corridor there is an
 *    ordinary rail that ends well below it, and under a ramp nothing.
 * 3. A wall is as thick as the space outside it allows. Each corner has one
 *    depth, shared by the walls that meet there, so the outside stays smooth.
 */
import {
  COPLANAR_JOIN_M,
  FLOOR_H,
  HY5_WALL_T,
  SEGMENT_WORLD_M,
  WALL_DEFAULT_H,
} from '../config';
import { dedupeRing, resampleByArcLength } from '../../dungeonHy4/densify';
import type { DeckEdge, FloorDeck } from '../floorDeck';
import { pointInPoly } from '../geom2';
import { CONNECTOR_HEADROOM_M } from '../mapIntegrity';
import type { CorridorPath } from '../path';
import type { Hy5Dungeon, Pt } from '../types';

/** One floor as built: the same corners as its mesh and its rim edges. */
export type Footprint = {
  id: number;
  isRoom: boolean;
  isRamp: boolean;
  /** Floor height at a point up to `grow` meters outside it, or null. */
  at(x: number, z: number, grow?: number): number | null;
};

function segDist(x: number, z: number, a: Pt, b: Pt): number {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const t = ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1e-12);
  const k = Math.max(0, Math.min(1, t));
  return Math.hypot(x - a.x - dx * k, z - a.z - dz * k);
}

function inTriangle(x: number, z: number, a: Pt, b: Pt, c: Pt): boolean {
  const side = (p: Pt, q: Pt) => (q.x - p.x) * (z - p.z) - (q.z - p.z) * (x - p.x);
  const s0 = side(a, b);
  const s1 = side(b, c);
  const s2 = side(c, a);
  return (s0 >= 0 && s1 >= 0 && s2 >= 0) || (s0 <= 0 && s1 <= 0 && s2 <= 0);
}

/** Skips the exact test for points well outside the floor. */
function boxed(
  points: readonly Pt[],
  floor: Omit<Footprint, 'at'> & { at(x: number, z: number, grow: number): number | null }
): Footprint {
  const xs = points.map((p) => p.x);
  const zs = points.map((p) => p.z);
  const x0 = Math.min(...xs);
  const x1 = Math.max(...xs);
  const z0 = Math.min(...zs);
  const z1 = Math.max(...zs);
  return {
    id: floor.id,
    isRoom: floor.isRoom,
    isRamp: floor.isRamp,
    at: (x, z, grow = 0) =>
      x < x0 - grow || x > x1 + grow || z < z0 - grow || z > z1 + grow
        ? null
        : floor.at(x, z, grow),
  };
}

function roomFootprint(id: number, outline: readonly Pt[], y: number): Footprint {
  const ring = resampleByArcLength(dedupeRing(outline), SEGMENT_WORLD_M, true);
  return boxed(ring, {
    id,
    isRoom: true,
    isRamp: false,
    at: (x, z, grow) => {
      if (pointInPoly(x, z, ring)) return y;
      if (grow <= 0) return null;
      const near = ring.some((a, i) => segDist(x, z, a, ring[(i + 1) % ring.length]!) <= grow);
      return near ? y : null;
    },
  });
}

function corridorFootprint(id: number, path: CorridorPath): Footprint {
  const st = path.stations;
  return boxed(st.flatMap((s) => [s.L, s.R]), {
    id,
    isRoom: false,
    isRamp: st.some((s) => Math.abs(s.y - st[0]!.y) > 0.01),
    at: (x, z, grow) => {
      let best = Infinity;
      let y: number | null = null;
      for (let i = 0; i < st.length - 1; i++) {
        const a = st[i]!;
        const b = st[i + 1]!;
        let d = Infinity;
        if (inTriangle(x, z, a.L, a.R, b.R) || inTriangle(x, z, a.L, b.R, b.L)) {
          d = 0;
        } else if (grow > 0) {
          d = Math.min(segDist(x, z, a.L, b.L), segDist(x, z, a.R, b.R));
          if (i === 0) d = Math.min(d, segDist(x, z, a.L, a.R));
          if (i === st.length - 2) d = Math.min(d, segDist(x, z, b.L, b.R));
        }
        if (d > grow || d >= best) continue;
        best = d;
        const dx = b.c.x - a.c.x;
        const dz = b.c.z - a.c.z;
        const t = ((x - a.c.x) * dx + (z - a.c.z) * dz) / (dx * dx + dz * dz || 1e-12);
        y = a.y + (b.y - a.y) * Math.max(0, Math.min(1, t));
      }
      return y;
    },
  });
}

export function buildFootprints(d: Hy5Dungeon, deck: FloorDeck): Footprint[] {
  const rooms = new Map(d.rooms.map((r) => [r.id, r]));
  return deck.surfaces.map((s) => {
    const path = deck.paths.get(s.id);
    return path
      ? corridorFootprint(s.id, path)
      : roomFootprint(s.id, rooms.get(s.id)!.outline, s.yLo);
  });
}

/** What stands on one point of a rim. */
type Rule =
  /** Up to a fixed height under a room, or an ordinary parapet. */
  | { kind: 'up'; topY: number | null }
  /** Down to a room below. */
  | { kind: 'down'; floorY: number };

export type RimPiece = { e: DeckEdge; rule: Rule };

/** Just outside a rim: on the next floor if the two touch. */
const OUTSIDE_M = 0.02;
/** How far in from the rim to look for floors above and below. */
const INSIDE_M = 0.35;
/** Walls stop this far short of a ramp they would pass under or a corridor they would hang into. */
const UNDER_MARGIN_M = 0.3;
/** Least space between a rail and the corridor over it, so the two never touch. */
const RAIL_GAP_M = 1;
/** Wall tops overlap the slab above by this much so no light shows through. */
const TOP_OVERLAP_M = 0.04;

type Vec = { x: number; z: number };

function unit(x: number, z: number): Vec {
  const L = Math.hypot(x, z) || 1;
  return { x: x / L, z: z / L };
}

function pointOn(e: DeckEdge, t: number): { x: number; y: number; z: number } {
  return {
    x: e.ax + (e.bx - e.ax) * t,
    y: e.y0 + (e.y1 - e.y0) * t,
    z: e.az + (e.bz - e.az) * t,
  };
}

/** The rule at one point, or null where no wall belongs. */
function ruleAt(e: DeckEdge, n: Vec, t: number, floors: readonly Footprint[]): Rule | null {
  const { x, y, z } = pointOn(e, t);
  const outX = x - n.x * OUTSIDE_M;
  const outZ = z - n.z * OUTSIDE_M;
  const inX = x + n.x * INSIDE_M;
  const inZ = z + n.z * INSIDE_M;

  let own: Footprint | undefined;
  let corridorBelowY = -Infinity;
  type Seen = { y: number; isRoom: boolean; isRamp: boolean };
  let above: Seen | null = null;
  let below: Seen | null = null;
  const see = (floorY: number | null, { isRoom, isRamp }: Footprint) => {
    if (floorY == null) return;
    if (floorY > y && (!above || floorY < above.y)) above = { y: floorY, isRoom, isRamp };
    if (floorY < y && (!below || floorY > below.y)) below = { y: floorY, isRoom, isRamp };
  };

  for (const f of floors) {
    const outside = f.at(outX, outZ);
    // Merged with the floor next to it, or with itself on a tight bend
    if (outside != null && Math.abs(outside - y) < COPLANAR_JOIN_M) return null;
    if (f.id === e.ownerId) {
      own = f;
      continue;
    }
    see(outside, f);
    const inside = f.at(inX, inZ);
    if (inside == null || Math.abs(inside - y) >= COPLANAR_JOIN_M) {
      see(inside, f);
    }
    if (f.isRoom) continue;
    const near = f.at(x, z, UNDER_MARGIN_M);
    if (near == null || Math.abs(near - y) < COPLANAR_JOIN_M) continue;
    see(near, f);
    if (near < y) corridorBelowY = Math.max(corridorBelowY, near);
    // Its base would stand in the corridor's headroom
    if (near < y && y - FLOOR_H < near + CONNECTOR_HEADROOM_M) return null;
  }

  // Narrowed by hand: assignments inside `see` are invisible to the compiler
  const over = above as Seen | null;
  const under = below as Seen | null;
  // A wall hung into a room below stays clear of the corridors that enter it
  const hangs =
    own?.isRoom && under?.isRoom && corridorBelowY < under.y - COPLANAR_JOIN_M;
  if (hangs) return { kind: 'down', floorY: under.y };
  if (!over) return { kind: 'up', topY: null };
  if (!over.isRoom) {
    const room = over.y - FLOOR_H - (y + WALL_DEFAULT_H);
    return over.isRamp || room < RAIL_GAP_M ? null : { kind: 'up', topY: null };
  }
  const topY = over.y - FLOOR_H + TOP_OVERLAP_M;
  return topY - y < 0.15 ? null : { kind: 'up', topY };
}

const ruleKey = (r: Rule | null): string =>
  r == null ? '' : r.kind === 'up' ? `up ${r.topY ?? ''}` : `down ${r.floorY}`;

const SAMPLE_M = 0.2;

/** Cut every rim wherever its rule changes, and drop the parts with no wall. */
export function cutRims(deck: FloorDeck, floors: readonly Footprint[]): RimPiece[] {
  const out: RimPiece[] = [];
  for (const e of deck.edges) {
    const n = unit(e.intoX, e.intoZ);
    const len = Math.hypot(e.bx - e.ax, e.bz - e.az);
    const steps = Math.max(2, Math.ceil(len / SAMPLE_M));
    const emit = (t0: number, t1: number, rule: Rule | null) => {
      if (!rule || (t1 - t0) * len < 1e-3) return;
      const a = pointOn(e, t0);
      const b = pointOn(e, t1);
      out.push({
        rule,
        e: { ...e, ax: a.x, az: a.z, bx: b.x, bz: b.z, y0: a.y, y1: b.y },
      });
    };
    // Sample cell centers: the corners belong to the neighboring rims too
    const mid = (i: number) => (i + 0.5) / steps;
    let start = 0;
    let rule = ruleAt(e, n, mid(0), floors);
    for (let i = 1; i < steps; i++) {
      const next = ruleAt(e, n, mid(i), floors);
      if (ruleKey(next) === ruleKey(rule)) continue;
      let lo = mid(i - 1);
      let hi = mid(i);
      for (let k = 0; k < 12; k++) {
        const m = (lo + hi) / 2;
        if (ruleKey(ruleAt(e, n, m, floors)) === ruleKey(rule)) lo = m;
        else hi = m;
      }
      emit(start, hi, rule);
      start = hi;
      rule = next;
    }
    emit(start, 1, rule);
  }
  return joinCorners(out);
}

/** Cut ends of two rims that cross land this close together. */
const CORNER_M = 0.12;

/** Give ends that meet one shared corner, so their walls join without a gap. */
function joinCorners(pieces: readonly RimPiece[]): RimPiece[] {
  const corners: { x: number; y: number; z: number }[] = [];
  const snap = (x: number, y: number, z: number) => {
    let best: (typeof corners)[number] | null = null;
    let bestD = CORNER_M;
    for (const c of corners) {
      if (Math.abs(c.y - y) >= COPLANAR_JOIN_M) continue;
      const d = Math.hypot(c.x - x, c.z - z);
      if (d < bestD) {
        best = c;
        bestD = d;
      }
    }
    if (!best) {
      best = { x, y, z };
      corners.push(best);
    }
    return best;
  };
  const out: RimPiece[] = [];
  for (const { e, rule } of pieces) {
    const a = snap(e.ax, e.y0, e.az);
    const b = snap(e.bx, e.y1, e.bz);
    if (a === b) continue;
    out.push({
      rule,
      e: { ...e, ax: a.x, az: a.z, bx: b.x, bz: b.z, y0: a.y, y1: b.y },
    });
  }
  return out;
}

/** Key of a corner. Ends that meet have equal coordinates after `joinCorners`. */
export function cornerKey(x: number, y: number, z: number): string {
  return `${x.toFixed(3)},${y.toFixed(3)},${z.toFixed(3)}`;
}

/** What `fitDepths` needs to know about a wall. */
type Standing = {
  e: DeckEdge;
  h: number;
  hA?: number;
  hB?: number;
  down: boolean;
  intoAX: number;
  intoAZ: number;
  intoBX: number;
  intoBZ: number;
};

/** Thinnest wall: between floors that almost touch. */
const MIN_DEPTH_M = 0.1;
/** Gap kept between the outside of a wall and the next floor. */
const CLEAR_M = 0.1;
/** Sharp corners reach out by at most this many wall thicknesses. */
const MAX_CORNER = 2.4;

/** True when a wall would stand in a floor, or in the walking space over it. */
function inTheWay(
  w: Standing,
  t: number,
  x: number,
  z: number,
  floors: readonly Footprint[]
): boolean {
  const y = w.e.y0 + (w.e.y1 - w.e.y0) * t;
  const h = w.hA == null || w.hB == null ? w.h : w.hA + (w.hB - w.hA) * t;
  const top = w.down ? y : y + h;
  const bottom = w.down ? y - h : y - FLOOR_H;
  for (const f of floors) {
    // Hanging walls end in the middle of a room, often where a corridor starts
    const floorY = f.at(x, z, w.down && !f.isRoom ? UNDER_MARGIN_M : 0);
    if (floorY == null) continue;
    // A wall that hangs into a room stands on that room's floor by design
    if (w.down && f.isRoom && floorY < y - COPLANAR_JOIN_M) continue;
    if (
      top > floorY - FLOOR_H + TOP_OVERLAP_M + 0.02 &&
      bottom < floorY + CONNECTOR_HEADROOM_M
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Set how deep each wall reaches outside its floor. The result is the length of
 * the corner vectors (`intoA*` / `intoB*`), in wall thicknesses.
 */
export function fitDepths(walls: Standing[], floors: readonly Footprint[]): void {
  const depth = new Map<string, number>();
  const keys = walls.map(({ e }) => [
    cornerKey(e.ax, e.y0, e.az),
    cornerKey(e.bx, e.y1, e.bz),
  ] as const);

  walls.forEach((w, i) => {
    for (const end of [0, 1] as const) {
      const ix = end === 0 ? w.intoAX : w.intoBX;
      const iz = end === 0 ? w.intoAZ : w.intoBZ;
      const u = unit(ix, iz);
      const p = pointOn(w.e, end);
      const want = HY5_WALL_T * Math.min(MAX_CORNER, Math.hypot(ix, iz));
      let fits = want;
      for (let s = MIN_DEPTH_M + 0.02; s < want + CLEAR_M; s += 0.08) {
        if (!inTheWay(w, end, p.x - u.x * s, p.z - u.z * s, floors)) continue;
        fits = Math.max(MIN_DEPTH_M, s - CLEAR_M);
        break;
      }
      const key = keys[i]![end];
      depth.set(key, Math.min(depth.get(key) ?? Infinity, fits));
    }
  });

  // A floor's corner can still reach in between two corners of a wall
  const blocked = (w: Standing, dA: number, dB: number): boolean => {
    const a = unit(w.intoAX, w.intoAZ);
    const b = unit(w.intoBX, w.intoBZ);
    for (const t of [0.15, 0.3, 0.5, 0.7, 0.85]) {
      const p = pointOn(w.e, t);
      const ox = a.x * dA * (1 - t) + b.x * dB * t;
      const oz = a.z * dA * (1 - t) + b.z * dB * t;
      const reach = Math.hypot(ox, oz);
      for (const k of [0.25, 0.5, 0.75, 1]) {
        if (reach * k < MIN_DEPTH_M) continue;
        if (inTheWay(w, t, p.x - ox * k, p.z - oz * k, floors)) return true;
      }
    }
    return false;
  };
  for (let pass = 0; pass < 12; pass++) {
    let changed = false;
    walls.forEach((w, i) => {
      const [ka, kb] = keys[i]!;
      const dA = depth.get(ka)!;
      const dB = depth.get(kb)!;
      if (dA <= MIN_DEPTH_M && dB <= MIN_DEPTH_M) return;
      if (!blocked(w, dA, dB)) return;
      depth.set(ka, Math.max(MIN_DEPTH_M, dA * 0.7));
      depth.set(kb, Math.max(MIN_DEPTH_M, dB * 0.7));
      changed = true;
    });
    if (!changed) break;
  }

  walls.forEach((w, i) => {
    const a = unit(w.intoAX, w.intoAZ);
    const b = unit(w.intoBX, w.intoBZ);
    const dA = depth.get(keys[i]![0])! / HY5_WALL_T;
    const dB = depth.get(keys[i]![1])! / HY5_WALL_T;
    w.intoAX = a.x * dA;
    w.intoAZ = a.z * dA;
    w.intoBX = b.x * dB;
    w.intoBZ = b.z * dB;
  });
}

/** Height of a wall at both ends, from its rule. */
export function wallHeights(
  e: DeckEdge,
  rule: Rule
): { h: number; hA?: number; hB?: number } {
  if (rule.kind === 'down') {
    return { h: Math.max(0, e.y0 - rule.floorY - TOP_OVERLAP_M) };
  }
  if (rule.topY == null) return { h: WALL_DEFAULT_H };
  const hA = Math.max(0.02, rule.topY - e.y0);
  const hB = Math.max(0.02, rule.topY - e.y1);
  const h = Math.max(hA, hB);
  // Level top over a climbing floor: each end has its own height
  return Math.abs(hA - hB) > 0.01 ? { h, hA, hB } : { h };
}
