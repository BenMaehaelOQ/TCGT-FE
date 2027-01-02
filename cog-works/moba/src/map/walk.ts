/**
 * Where a unit can stand and how it gets somewhere. Plain arithmetic on the map
 * data: no graphics, no browser, so a server gives the same answers.
 */
import type { LaneId, MobaMap, Point, Structure, Team } from './types';

/** A solid circle on the map, such as a standing tower. */
export type Blocker = Point & { readonly r: number };

/** Square roots are exact in every JavaScript engine; Math.hypot is not. */
const length = (x: number, z: number): number => Math.sqrt(x * x + z * z);

export const distance = (a: Point, b: Point): number =>
  length(a.x - b.x, a.z - b.z);

function distanceToLine(x: number, z: number, points: readonly Point[]): number {
  const first = points[0]!;
  let best = length(x - first.x, z - first.z);
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const t = ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz);
    const s = Math.max(0, Math.min(1, t));
    best = Math.min(best, length(x - a.x - dx * s, z - a.z - dz * s));
  }
  return best;
}

/**
 * How far inside the walkable ground a place is, in meters; negative in a wall.
 * The true distance to the nearest wall is never less than this.
 */
export function groundClearance(map: MobaMap, x: number, z: number): number {
  let best = -Infinity;
  for (const g of map.ground) {
    best = Math.max(best, g.r - distanceToLine(x, z, g.points));
  }
  return Math.min(best, map.halfSize - Math.abs(x), map.halfSize - Math.abs(z));
}

/** How far over a pit a place is, in meters; negative on solid terrain. */
export function voidDepth(map: MobaMap, x: number, z: number): number {
  let best = -Infinity;
  for (const v of map.voids) {
    best = Math.max(best, v.r - distanceToLine(x, z, v.points));
  }
  return best;
}

/** Nothing holds up a unit whose center is here. */
export const overVoid = (map: MobaMap, at: Point): boolean =>
  voidDepth(map, at.x, at.z) > 0;

/** Clearance for someone who minds the pits. */
const safeClearance = (map: MobaMap, x: number, z: number): number =>
  Math.min(groundClearance(map, x, z), -voidDepth(map, x, z));

/** Waypoints along a lane in the direction `team` attacks. */
export function lanePath(map: MobaMap, lane: LaneId, team: Team): readonly Point[] {
  const path = map.lanes[lane];
  return team === 'blue' ? path : [...path].reverse();
}

/** The structures that still block the way, given the ids of destroyed ones. */
export function standing(
  map: MobaMap,
  destroyed: ReadonlySet<string> = new Set()
): Structure[] {
  return map.structures.filter((s) => !destroyed.has(s.id));
}

const CELL = 1;
const TOLERANCE = 1e-6;
const DIAGONAL = Math.SQRT2;
/** Longest move `slide` makes before it looks for walls again. */
const SLIDE_STEP = 0.25;

/** Walking on one map. Build it once; it holds no state about units. */
export class WalkMap {
  readonly map: MobaMap;
  private readonly size: number;
  /** Clearance from walls and pits at the center of each cell. */
  private readonly cells: Float64Array;

  constructor(map: MobaMap) {
    this.map = map;
    this.size = Math.round((map.halfSize * 2) / CELL);
    this.cells = new Float64Array(this.size * this.size);
    for (let i = 0; i < this.cells.length; i++) {
      const c = this.center(i);
      this.cells[i] = safeClearance(map, c.x, c.z);
    }
  }

  private center(i: number): Point {
    return {
      x: ((i % this.size) + 0.5) * CELL - this.map.halfSize,
      z: (Math.floor(i / this.size) + 0.5) * CELL - this.map.halfSize,
    };
  }

  private clearance(x: number, z: number, blockers: readonly Blocker[]): number {
    let c = safeClearance(this.map, x, z);
    for (const b of blockers) c = Math.min(c, length(x - b.x, z - b.z) - b.r);
    return c;
  }

  /** Room before a wall or tower. Pits do not stop anyone. */
  private openClearance(x: number, z: number, blockers: readonly Blocker[]): number {
    let c = Math.max(groundClearance(this.map, x, z), voidDepth(this.map, x, z));
    for (const b of blockers) c = Math.min(c, length(x - b.x, z - b.z) - b.r);
    return c;
  }

  private cellClearance(i: number, blockers: readonly Blocker[]): number {
    let c = this.cells[i]!;
    if (blockers.length === 0) return c;
    const at = this.center(i);
    for (const b of blockers) c = Math.min(c, length(at.x - b.x, at.z - b.z) - b.r);
    return c;
  }

  /**
   * A cheap lower bound on `clearance`: the cell's own value, less the most it
   * can differ inside the cell.
   */
  private roughClearance(x: number, z: number, blockers: readonly Blocker[]): number {
    const col = Math.floor((x + this.map.halfSize) / CELL);
    const row = Math.floor((z + this.map.halfSize) / CELL);
    if (col < 0 || row < 0 || col >= this.size || row >= this.size) return -Infinity;
    let c = this.cells[row * this.size + col]! - (CELL * DIAGONAL) / 2;
    for (const b of blockers) c = Math.min(c, length(x - b.x, z - b.z) - b.r);
    return c;
  }

  /** Whether a body of radius `r` fits here. */
  canStand(at: Point, r: number, blockers: readonly Blocker[] = []): boolean {
    return this.clearance(at.x, at.z, blockers) >= r - TOLERANCE;
  }

  /** Whether a body of radius `r` can walk straight from `a` to `b`. */
  canWalkStraight(
    a: Point,
    b: Point,
    r: number,
    blockers: readonly Blocker[] = []
  ): boolean {
    const total = distance(a, b);
    if (!this.canStand(b, r, blockers)) return false;
    // Clearance falls by at most one meter per meter walked, so the room left at
    // one place says how far ahead is free.
    for (let t = 0; t < total; ) {
      const s = t / total;
      const x = a.x + (b.x - a.x) * s;
      const z = a.z + (b.z - a.z) * s;
      let room = this.roughClearance(x, z, blockers) - r;
      // Close to a wall: measure exactly
      if (room < 0.5) room = this.clearance(x, z, blockers) - r;
      if (room < -TOLERANCE) return false;
      t += Math.max(room, 0.05);
    }
    return true;
  }

  /** The place itself if a body fits there, else the closest one on a 1 m grid. */
  nearestStandable(at: Point, r: number, blockers: readonly Blocker[] = []): Point {
    if (this.canStand(at, r, blockers)) return at;
    const cell = this.nearestCell(at, r, blockers, false);
    return cell < 0 ? at : this.center(cell);
  }

  private nearestCell(
    at: Point,
    r: number,
    blockers: readonly Blocker[],
    straight: boolean
  ): number {
    const edge = this.map.halfSize;
    const index = (v: number) =>
      Math.max(0, Math.min(this.size - 1, Math.floor((v + edge) / CELL)));
    const inside = (v: number) => Math.max(-edge, Math.min(edge, v));
    const middle = { x: inside(at.x), z: inside(at.z) };
    // Look in a growing square, and stop once nothing outside it can be closer
    for (let reach = 2; ; reach *= 2) {
      let best = -1;
      let bestD = Infinity;
      for (let row = index(middle.z - reach); row <= index(middle.z + reach); row++) {
        for (let col = index(middle.x - reach); col <= index(middle.x + reach); col++) {
          const i = row * this.size + col;
          const d = distance(middle, this.center(i));
          if (d >= bestD || this.cellClearance(i, blockers) < r) continue;
          if (straight && !this.canWalkStraight(at, this.center(i), r, blockers)) continue;
          best = i;
          bestD = d;
        }
      }
      if (bestD <= reach || reach > edge * 2) return best;
    }
  }

  /**
   * Where a body ends up when it tries to go straight to `to`: walls and
   * towers stop it or make it slide along them. This is the check a server runs
   * on every step, whoever chose the direction. Pits do not stop it: check
   * `overVoid` on the result.
   */
  slide(from: Point, to: Point, r: number, blockers: readonly Blocker[] = []): Point {
    if (this.canWalkStraight(from, to, r, blockers)) return to;
    const steps = Math.max(1, Math.ceil(distance(from, to) / SLIDE_STEP));
    const dx = (to.x - from.x) / steps;
    const dz = (to.z - from.z) / steps;
    let at = from;
    for (let i = 0; i < steps; i++) {
      let next: Point = { x: at.x + dx, z: at.z + dz };
      for (let push = 0; push < 3; push++) {
        const room = this.openClearance(next.x, next.z, blockers) - r;
        if (room >= 0) break;
        // Uphill in clearance is away from the wall
        const h = 0.01;
        const gx =
          this.openClearance(next.x + h, next.z, blockers) -
          this.openClearance(next.x - h, next.z, blockers);
        const gz =
          this.openClearance(next.x, next.z + h, blockers) -
          this.openClearance(next.x, next.z - h, blockers);
        const g = length(gx, gz);
        if (g === 0) break;
        next = { x: next.x - (gx / g) * room, z: next.z - (gz / g) * room };
      }
      if (this.openClearance(next.x, next.z, blockers) < r - TOLERANCE) break;
      at = next;
    }
    return at;
  }

  /**
   * Waypoints from `from` to `to`, without `from`. A target inside a wall or a
   * tower becomes the nearest free place. Empty when there is no way.
   */
  findPath(
    from: Point,
    to: Point,
    r: number,
    blockers: readonly Blocker[] = []
  ): Point[] {
    const start = this.nearestStandable(from, r, blockers);
    const goal = this.nearestStandable(to, r, blockers);
    const lead = start === from ? [] : [start];
    if (this.canWalkStraight(start, goal, r, blockers)) return [...lead, goal];

    const startCell = this.nearestCell(start, r, blockers, true);
    const goalCell = this.nearestCell(goal, r, blockers, true);
    if (startCell < 0 || goalCell < 0) return [];
    const route = this.searchCells(startCell, goalCell, r, blockers);
    if (!route) return [];
    return [
      ...lead,
      ...this.straighten(
        [start, ...route.map((i) => this.center(i)), goal],
        r,
        blockers
      ),
    ];
  }

  /** A* over the cells. */
  private searchCells(
    start: number,
    goal: number,
    r: number,
    blockers: readonly Blocker[]
  ): number[] | null {
    const n = this.size;
    const cost = new Float64Array(this.cells.length).fill(Infinity);
    const came = new Int32Array(this.cells.length).fill(-1);
    const done = new Uint8Array(this.cells.length);
    const goalAt = this.center(goal);
    const open = new MinHeap();
    cost[start] = 0;
    open.push(start, 0);

    for (let cur = open.pop(); cur >= 0; cur = open.pop()) {
      if (cur === goal) {
        const route = [cur];
        for (let i = came[cur]!; i >= 0; i = came[i]!) route.push(i);
        return route.reverse();
      }
      if (done[cur]) continue;
      done[cur] = 1;
      const col = cur % n;
      const row = (cur - col) / n;
      const here = this.cellClearance(cur, blockers);
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          const c = col + dx;
          const w = row + dz;
          if ((!dx && !dz) || c < 0 || w < 0 || c >= n || w >= n) continue;
          const next = w * n + c;
          if (done[next]) continue;
          const step = (dx && dz ? DIAGONAL : 1) * CELL;
          const g = cost[cur]! + step;
          if (g >= cost[next]!) continue;
          const there = this.cellClearance(next, blockers);
          if (there < r) continue;
          const tight = Math.min(here, there) < r + step / 2;
          if (
            tight &&
            !this.canWalkStraight(this.center(cur), this.center(next), r, blockers)
          ) {
            continue;
          }
          cost[next] = g;
          came[next] = cur;
          open.push(next, g + distance(this.center(next), goalAt));
        }
      }
    }
    return null;
  }

  /** Drop every waypoint that can be skipped by walking straight. */
  private straighten(
    points: readonly Point[],
    r: number,
    blockers: readonly Blocker[]
  ): Point[] {
    const out: Point[] = [];
    let at = 0;
    while (at < points.length - 1) {
      let next = points.length - 1;
      while (
        next > at + 1 &&
        !this.canWalkStraight(points[at]!, points[next]!, r, blockers)
      ) {
        next--;
      }
      out.push(points[next]!);
      at = next;
    }
    return out;
  }
}

/** Walk `meters` along `path`. Returns the new place and the waypoints left. */
export function advance(
  from: Point,
  path: readonly Point[],
  meters: number
): { at: Point; path: readonly Point[] } {
  let at = from;
  let left = meters;
  for (let i = 0; i < path.length; i++) {
    const next = path[i]!;
    const d = distance(at, next);
    if (d > left) {
      const s = left / d;
      return {
        at: { x: at.x + (next.x - at.x) * s, z: at.z + (next.z - at.z) * s },
        path: path.slice(i),
      };
    }
    left -= d;
    at = next;
  }
  return { at, path: [] };
}

export function pathLength(from: Point, path: readonly Point[]): number {
  let total = 0;
  let at = from;
  for (const next of path) {
    total += distance(at, next);
    at = next;
  }
  return total;
}

/** Lowest score first. */
class MinHeap {
  private readonly ids: number[] = [];
  private readonly scores: number[] = [];

  push(id: number, score: number): void {
    let i = this.ids.length;
    this.ids.push(id);
    this.scores.push(score);
    while (i > 0) {
      const up = (i - 1) >> 1;
      if (this.scores[up]! <= score) break;
      this.ids[i] = this.ids[up]!;
      this.scores[i] = this.scores[up]!;
      i = up;
    }
    this.ids[i] = id;
    this.scores[i] = score;
  }

  /** -1 when empty. */
  pop(): number {
    if (this.ids.length === 0) return -1;
    const top = this.ids[0]!;
    const id = this.ids.pop()!;
    const score = this.scores.pop()!;
    const n = this.ids.length;
    if (n > 0) {
      let i = 0;
      for (;;) {
        let kid = i * 2 + 1;
        if (kid >= n) break;
        if (kid + 1 < n && this.scores[kid + 1]! < this.scores[kid]!) kid++;
        if (this.scores[kid]! >= score) break;
        this.ids[i] = this.ids[kid]!;
        this.scores[i] = this.scores[kid]!;
        i = kid;
      }
      this.ids[i] = id;
      this.scores[i] = score;
    }
    return top;
  }
}
