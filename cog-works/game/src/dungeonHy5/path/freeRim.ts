import { CORRIDOR_TAIL_PAST_RIM_M } from '../../dungeonHy4/corridors';
import type { Hy5Dungeon, Pt } from '../types';
import { dungeonWorldFns } from '../types';
import { pointInPoly } from '../geom2';
import { parallelTransport } from './spine';

/**
 * Snap freeRim waypoints to **open-mesh outline exit + pastM**.
 *
 * IR freeRim is ellipse/blob-envelope + 1m — can land inside the wobble blob
 * or overshoot. After open outlines exist, place freeRim exactly:
 *   center ──tail──▶ (outline exit + pastM) ── free run …
 * so grade/walls start outside the pad floor (no mouth fins / early rise).
 */
export function snapFreeRimsPastOutlines(
  d: Pick<Hy5Dungeon, 'width' | 'height' | 'cellSize' | 'rooms'>,
  pastM = CORRIDOR_TAIL_PAST_RIM_M
): void {
  const wfn = dungeonWorldFns(d);
  const invX = (wx: number) =>
    wx / d.cellSize + d.width * 0.5 - 0.5;
  const invZ = (wz: number) =>
    wz / d.cellSize + d.height * 0.5 - 0.5;

  for (const c of d.rooms) {
    if (c.kind !== 'corridor' || !c.spine?.waypoints) continue;
    const wps = c.spine.waypoints;
    if (wps.length < 4) continue;
    const roomA = d.rooms.find((r) => r.id === c.linkA && r.kind === 'open');
    const roomB = d.rooms.find((r) => r.id === c.linkB && r.kind === 'open');
    if (!roomA?.outline?.length || !roomB?.outline?.length) continue;

    const centerA = {
      x: wfn.worldX(wps[0]!.x),
      z: wfn.worldZ(wps[0]!.z),
    };
    const centerB = {
      x: wfn.worldX(wps[wps.length - 1]!.x),
      z: wfn.worldZ(wps[wps.length - 1]!.z),
    };
    // Aim freeRim along existing IR direction (toward current freeRim)
    const aimA = {
      x: wfn.worldX(wps[1]!.x),
      z: wfn.worldZ(wps[1]!.z),
    };
    const aimB = {
      x: wfn.worldX(wps[wps.length - 2]!.x),
      z: wfn.worldZ(wps[wps.length - 2]!.z),
    };

    const frA = freeRimWorldPastOutline(centerA, aimA, roomA.outline, pastM);
    const frB = freeRimWorldPastOutline(centerB, aimB, roomB.outline, pastM);
    if (frA) {
      wps[1] = { x: invX(frA.x), z: invZ(frA.z) };
    }
    if (frB) {
      wps[wps.length - 2] = { x: invX(frB.x), z: invZ(frB.z) };
    }

    // Recompute grade band on updated control poly (cell space arc)
    const fracs = controlArcFractions(wps);
    if (fracs) {
      c.spine.gradeT0 = fracs.g0;
      c.spine.gradeT1 = fracs.g1;
    }
  }
}

/** Level run a ramp keeps past its pad, so the pad wall opens at the mouth (unit space). */
const MOUTH_LEVEL_M = 0.35;
/** Shortest share of the path a ramp may climb over. */
const MIN_GRADE_SPAN = 0.15;

/**
 * FreeRim marks where the centerline leaves a pad. Pads are lobed and corridors
 * are wide, so an edge can still be over the pad there, and a ramp that starts
 * climbing leaves the pad's lip across its mouth. Hold the ramp level until its
 * whole width is clear.
 */
export function levelUntilClearOfPads(
  spine: readonly Pt[],
  cum: readonly number[],
  total: number,
  band: { g0: number; g1: number },
  hw: number,
  padA?: readonly Pt[],
  padB?: readonly Pt[]
): { g0: number; g1: number } {
  const n = spine.length;
  const frames = parallelTransport(spine);
  // `toPad` is the travel direction back to the pad: +1 along the path, -1 against
  const overPad = (i: number, pad: readonly Pt[], toPad: number): boolean => {
    const p = spine[i]!;
    const f = frames[i]!;
    for (const w of [-1, -0.5, 0, 0.5, 1]) {
      const off = w * (hw + MOUTH_LEVEL_M * 0.5);
      const x = p.x + f.nx * off;
      const z = p.z + f.nz * off;
      const back = toPad * MOUTH_LEVEL_M;
      if (pointInPoly(x, z, pad)) return true;
      if (pointInPoly(x + f.tx * back, z + f.tz * back, pad)) return true;
    }
    return false;
  };
  // Height is linear between path points, so the climb has to start on one
  let { g0, g1 } = band;
  if (padA && padA.length >= 3) {
    let i = 0;
    while (i < n - 1 && overPad(i, padA, -1)) i++;
    g0 = Math.max(g0, cum[i]! / total);
  }
  if (padB && padB.length >= 3) {
    let i = n - 1;
    while (i > 0 && overPad(i, padB, 1)) i--;
    g1 = Math.min(g1, cum[i]! / total);
  }
  // No room left to climb: keep the freeRim band and let the map check reject it
  return g1 - g0 >= MIN_GRADE_SPAN ? { g0, g1 } : band;
}

/** World freeRim = last outline exit along center→aim ray, then +pastM out. */
export function freeRimWorldPastOutline(
  center: Pt,
  aim: Pt,
  outline: readonly Pt[],
  pastM: number
): Pt | null {
  if (outline.length < 3) return null;
  let dx = aim.x - center.x;
  let dz = aim.z - center.z;
  const L = Math.hypot(dx, dz);
  if (L < 1e-9) return null;
  dx /= L;
  dz /= L;

  // Segment hits on outline (exact) — farthest positive t is mesh exit
  const maxT = Math.max(L + pastM + 12, 24);
  let exitT = rayExitOrNearest(center, dx, dz, outline, maxT);
  // Prefer last inside→outside march if ray clips a concave lobe
  const step = 0.06;
  let prevIn = pointInPoly(center.x, center.z, outline);
  let marchExit = -1;
  for (let t = step; t <= maxT; t += step) {
    const inside = pointInPoly(
      center.x + dx * t,
      center.z + dz * t,
      outline
    );
    if (prevIn && !inside) marchExit = t;
    prevIn = inside;
  }
  if (marchExit > exitT) exitT = marchExit;
  if (exitT < 0) exitT = L;
  // Refine: back up to true boundary within one step
  if (exitT > step) {
    let lo = Math.max(0, exitT - step);
    let hi = exitT;
    for (let k = 0; k < 12; k++) {
      const mid = (lo + hi) * 0.5;
      if (
        pointInPoly(center.x + dx * mid, center.z + dz * mid, outline)
      ) {
        lo = mid;
      } else {
        hi = mid;
      }
    }
    exitT = hi;
  }
  const tFree = exitT + pastM;
  return {
    x: center.x + dx * tFree,
    z: center.z + dz * tFree,
  };
}

function rayExitOrNearest(
  center: Pt,
  dx: number,
  dz: number,
  outline: readonly Pt[],
  maxT: number
): number {
  // Segment intersections with outline edges; take farthest t>0
  let best = -1;
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i]!;
    const b = outline[(i + 1) % outline.length]!;
    const t = raySegT(center.x, center.z, dx, dz, a.x, a.z, b.x, b.z);
    if (t != null && t > 0 && t < maxT) best = Math.max(best, t);
  }
  return best;
}

/** Ray P+tD vs segment AB → t or null. */
function raySegT(
  px: number,
  pz: number,
  dx: number,
  dz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number
): number | null {
  const ex = bx - ax;
  const ez = bz - az;
  const det = dx * ez - dz * ex;
  if (Math.abs(det) < 1e-12) return null;
  const rx = ax - px;
  const rz = az - pz;
  const t = (rx * ez - rz * ex) / det;
  const u = (rx * dz - rz * dx) / det;
  if (t < 0 || u < -1e-9 || u > 1 + 1e-9) return null;
  return t;
}


export function controlArcFractions(
  wps: readonly { x: number; z: number }[]
): { g0: number; g1: number } | null {
  if (wps.length < 4) return null;
  let total = 0;
  const cum = [0];
  for (let i = 1; i < wps.length; i++) {
    total += Math.hypot(
      wps[i]!.x - wps[i - 1]!.x,
      wps[i]!.z - wps[i - 1]!.z
    );
    cum.push(total);
  }
  if (total < 1e-9) return null;
  return {
    g0: cum[1]! / total,
    g1: cum[wps.length - 2]! / total,
  };
}
