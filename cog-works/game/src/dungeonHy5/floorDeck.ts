/**
 * Every floor of the map (rooms, corridors, ramps) and the edges around it.
 *
 * Which edges get a wall, and how high and thick it is, is decided for the whole
 * map at once in mesh/wallOutline.ts.
 */
import {
  MIN_EDGE_M,
  SEGMENT_WORLD_M,
} from './config';
import {
  dedupeRing,
  resampleByArcLength,
  signedArea,
} from '../dungeonHy4/densify';
import {
  buildCorridorPath,
  type CorridorPath,
} from './path';
import type { Hy5Dungeon, Pt } from './types';
import { isCorridor, isOpen } from './types';

export type FloorSurf = {
  id: number;
  kind: 'open' | 'flat' | 'slope';
  poly: Pt[];
  yLo: number;
  yHi: number;
};

/** Candidate wall edge sitting on a floor rim/rail. */
export type DeckEdge = {
  ownerId: number;
  ax: number;
  az: number;
  bx: number;
  bz: number;
  /** Floor top at A / B (slope can rise). */
  y0: number;
  y1: number;
  /** Toward walkable. */
  intoX: number;
  intoZ: number;
};

export type FloorDeck = {
  surfaces: FloorSurf[];
  edges: DeckEdge[];
  paths: Map<number, CorridorPath>;
};

const MIN_EDGE = MIN_EDGE_M;

function ringInto(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  ccw: boolean
): { intoX: number; intoZ: number } {
  const dx = bx - ax;
  const dz = bz - az;
  const len = Math.hypot(dx, dz) || 1;
  const leftX = -dz / len;
  const leftZ = dx / len;
  return ccw
    ? { intoX: leftX, intoZ: leftZ }
    : { intoX: -leftX, intoZ: -leftZ };
}

function outlineEdges(
  ownerId: number,
  outline: readonly Pt[],
  y: number
): DeckEdge[] {
  // Post-scale world segment (matches path station spacing after scale)
  const ring = resampleByArcLength(dedupeRing(outline), SEGMENT_WORLD_M, true);
  if (ring.length < 3) return [];
  const ccw = signedArea(ring) >= 0;
  const out: DeckEdge[] = [];
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % n]!;
    if (Math.hypot(b.x - a.x, b.z - a.z) < MIN_EDGE) continue;
    const { intoX, intoZ } = ringInto(a.x, a.z, b.x, b.z, ccw);
    out.push({
      ownerId,
      ax: a.x,
      az: a.z,
      bx: b.x,
      bz: b.z,
      y0: y,
      y1: y,
      intoX,
      intoZ,
    });
  }
  return out;
}

/**
 * Ribbon L/R rails only — never L↔R endcaps.
 *
 * Inner-rail segs on tight turns can be shorter than MIN_EDGE. We still emit
 * them (extrude allows tiny length) — **do not** merge across turns into a
 * long chord. Blind merge built bulkhead walls at ramp freeRim landings
 * (straight edge spanning several stations, maxDev ~ corridor width).
 */
function corridorRibbonEdges(
  ownerId: number,
  st: readonly import('./path').PathStation[],
  s0 = 0,
  s1 = 1
): DeckEdge[] {
  const out: DeckEdge[] = [];
  if (st.length < 2) return out;
  const lo = Math.min(s0, s1);
  const hi = Math.max(s0, s1);
  /** Only skip true degenerates (duplicate samples). */
  const DEGEN = 1e-4;

  for (let i = 0; i < st.length - 1; i++) {
    const a = st[i]!;
    const b = st[i + 1]!;
    const sm = (a.s + b.s) * 0.5;
    if (sm + 1e-9 < lo || sm - 1e-9 > hi) continue;
    for (const side of ['L', 'R'] as const) {
      const A = side === 'L' ? a.L : a.R;
      const B = side === 'L' ? b.L : b.R;
      if (Math.hypot(B.x - A.x, B.z - A.z) < DEGEN) continue;
      const intoX = side === 'L' ? -a.nx : a.nx;
      const intoZ = side === 'L' ? -a.nz : a.nz;
      out.push({
        ownerId,
        ax: A.x,
        az: A.z,
        bx: B.x,
        bz: B.z,
        y0: a.y,
        y1: b.y,
        intoX,
        intoZ,
      });
    }
  }
  return out;
}

function thinPoly(poly: readonly Pt[], maxVerts: number): Pt[] {
  if (poly.length <= maxVerts) {
    return poly.map((p) => ({ x: p.x, z: p.z }));
  }
  const out: Pt[] = [];
  const n = poly.length;
  for (let i = 0; i < maxVerts; i++) {
    const p = poly[Math.min(n - 1, Math.floor((i * n) / maxVerts))]!;
    out.push({ x: p.x, z: p.z });
  }
  return out;
}

/**
 * Build the one deck: surfaces (for void / height) + every wall edge candidate.
 */
export function buildFloorDeck(d: Hy5Dungeon): FloorDeck {
  const surfaces: FloorSurf[] = [];
  const edges: DeckEdge[] = [];
  const paths = new Map<number, CorridorPath>();

  for (const c of d.rooms) {
    if (isOpen(c) && c.outline.length >= 3) {
      surfaces.push({
        id: c.id,
        kind: 'open',
        poly: thinPoly(c.outline, 96),
        yLo: c.y,
        yHi: c.y,
      });
      edges.push(...outlineEdges(c.id, c.outline, c.y));
      continue;
    }

    if (!isCorridor(c) || !c.spine) continue;
    // Prefer once-baked path from generate; fallback for tests without bake
    const path = d.paths?.get(c.id) ?? buildCorridorPath(c, d);
    if (!path) continue;
    paths.set(c.id, path);

    const yLo = Math.min(
      ...path.stations.map((S) => S.y),
      c.y,
      c.yEnd ?? c.y
    );
    const yHi = Math.max(
      ...path.stations.map((S) => S.y),
      c.y,
      c.yEnd ?? c.y
    );
    surfaces.push({
      id: c.id,
      kind: Math.abs(yHi - yLo) > 1e-6 ? 'slope' : 'flat',
      poly: thinPoly(path.outline, 160),
      yLo,
      yHi,
    });
    // Full ribbon rails; void drops segments through pads (mouth + no pillars)
    edges.push(...corridorRibbonEdges(c.id, path.stations, 0, 1));
  }

  return { surfaces, edges, paths };
}

export { pointInPoly } from './geom2';
