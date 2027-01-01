/**
 * Live wall selection — sacred topology.
 *
 * Void gate → hang/up drop → doorway carve → miter → endcap marks.
 * Visual and collision skins both consume this; neither re-runs densify/void.
 */
import {
  DOOR_HEIGHT_M,
  DOOR_WIDTH_M,
  FLOOR_H,
  HY5_WALL_T,
  MAX_SEAL_ARC_M,
  STORY_RISE,
  VOID_PROBE_M,
  WALL_DEFAULT_H,
  WALL_VERT_EPS_M,
} from '../config';
import {
  buildFloorDeck,
  deckEdgeTouchesVoid,
  wallDropFromDeck,
  type DeckEdge,
  type FloorDeck,
} from '../floorDeck';
import { CONNECTOR_HEADROOM_M } from '../mapIntegrity';
import { corridorFloorYAt, type CorridorPath } from '../path';
import type { Hy5Dungeon } from '../types';
import { miterInto } from './extrude';
import type { BufferGeo } from './three';

/** Hard cap when hanging past multi-story voids. */
const WALL_MAX_H = STORY_RISE * 3;

export type UnionWallStats = {
  deckEdges: number;
  liveWalls: number;
  /** @deprecated alias for tests */
  storyEdges: number;
  storyWalls: number;
  slopeRailSegs: number;
  slopeWalls: number;
  maxBottomGap: number;
  maxHang: number;
  parapets: number;
  hangs: number;
  ceilingContacts: number;
  doorwayEdges: number;
  endcaps: number;
};

export type LiveWall = {
  e: DeckEdge;
  /** Final extrude length (full hang, or full − DOOR_HEIGHT at doorways). */
  h: number;
  /** Full drop to lower floor (before doorway carve). */
  fullH: number;
  floorBelowY: number | null;
  down: boolean;
  /** Free height under hang (DOOR_HEIGHT_M at doorways). */
  bottomGap: number;
  kind: string | undefined;
  intoAX: number;
  intoAZ: number;
  intoBX: number;
  intoBZ: number;
  /**
   * Heights at ends A and B when they differ (`h` is then the taller one).
   * Keeps the top level where a ramp's rail runs up under a deck.
   */
  hA?: number;
  hB?: number;
  /** How far the wall reaches outside its floor. Thinned beside a corridor. */
  thickness?: number;
};

export type LiveWallEndcaps = { capA: boolean; capB: boolean };

export type LiveWallSet = {
  deck: FloorDeck;
  walls: LiveWall[];
  endcaps: LiveWallEndcaps[];
  stats: UnionWallStats;
};

function vertKey(x: number, z: number): string {
  return `${Math.round(x / WALL_VERT_EPS_M)},${Math.round(z / WALL_VERT_EPS_M)}`;
}

function unit(x: number, z: number): { x: number; z: number } {
  const L = Math.hypot(x, z) || 1;
  return { x: x / L, z: z / L };
}

function exteriorTurn(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  cx: number,
  cz: number
): number {
  const d1x = bx - ax;
  const d1z = bz - az;
  const d2x = cx - bx;
  const d2z = cz - bz;
  const L1 = Math.hypot(d1x, d1z) || 1;
  const L2 = Math.hypot(d2x, d2z) || 1;
  const ux1 = d1x / L1;
  const uz1 = d1z / L1;
  const ux2 = d2x / L2;
  const uz2 = d2z / L2;
  const cross = ux1 * uz2 - uz1 * ux2;
  const dot = ux1 * ux2 + uz1 * uz2;
  return Math.PI + Math.atan2(cross, dot);
}

function applyMiterIntos(live: LiveWall[]): void {
  type Hit = { i: number; end: 'A' | 'B' };
  const at = new Map<string, Hit[]>();
  const add = (k: string, hit: Hit) => {
    const arr = at.get(k);
    if (arr) arr.push(hit);
    else at.set(k, [hit]);
  };
  for (let i = 0; i < live.length; i++) {
    const e = live[i]!.e;
    add(vertKey(e.ax, e.az), { i, end: 'A' });
    add(vertKey(e.bx, e.bz), { i, end: 'B' });
  }

  for (const hits of at.values()) {
    if (hits.length < 2) continue;
    for (let a = 0; a < hits.length; a++) {
      for (let b = a + 1; b < hits.length; b++) {
        const ha = hits[a]!;
        const hb = hits[b]!;
        if (ha.i === hb.i) continue;
        const wa = live[ha.i]!;
        const wb = live[hb.i]!;
        const ea = wa.e;
        const eb = wb.e;

        const vx = ha.end === 'A' ? ea.ax : ea.bx;
        const vz = ha.end === 'A' ? ea.az : ea.bz;
        const aFarX = ha.end === 'A' ? ea.bx : ea.ax;
        const aFarZ = ha.end === 'A' ? ea.bz : ea.az;
        const bFarX = hb.end === 'A' ? eb.bx : eb.ax;
        const bFarZ = hb.end === 'A' ? eb.bz : eb.az;

        const ext = Math.max(
          exteriorTurn(aFarX, aFarZ, vx, vz, bFarX, bFarZ),
          exteriorTurn(bFarX, bFarZ, vx, vz, aFarX, aFarZ)
        );

        const na = unit(ea.intoX, ea.intoZ);
        const nb = unit(eb.intoX, eb.intoZ);
        if (na.x * nb.x + na.z * nb.z < -0.92) continue;

        const maxM = ext > Math.PI + 0.02 ? 3.2 : 2.4;
        const m = miterInto(na.x, na.z, nb.x, nb.z, maxM);

        if (ha.end === 'A') {
          wa.intoAX = m.x;
          wa.intoAZ = m.z;
        } else {
          wa.intoBX = m.x;
          wa.intoBZ = m.z;
        }
        if (hb.end === 'A') {
          wb.intoAX = m.x;
          wb.intoAZ = m.z;
        } else {
          wb.intoBX = m.x;
          wb.intoBZ = m.z;
        }
      }
    }
  }
}

/**
 * End needs a face/plug when no co-located wall, **or** when this wall
 * rises higher than every neighbor at that vertex (tall hang next to a
 * short parapet left the upper side open under degree-only free ends).
 */
export const ENDCAP_HEIGHT_MISMATCH_EPS_M = 0.2;

/**
 * Free ends + height-mismatch ends. Exported for unit tests.
 */
export function markExposedEndcaps(
  live: readonly LiveWall[]
): LiveWallEndcaps[] {
  type VertHit = { i: number; h: number; t: number };
  const thick = (w: LiveWall) => w.thickness ?? HY5_WALL_T;
  const at = new Map<string, VertHit[]>();
  const add = (k: string, hit: VertHit) => {
    const arr = at.get(k);
    if (arr) arr.push(hit);
    else at.set(k, [hit]);
  };
  for (let i = 0; i < live.length; i++) {
    const w = live[i]!;
    if (w.h < 0.15) continue;
    add(vertKey(w.e.ax, w.e.az), { i, h: w.h, t: thick(w) });
    add(vertKey(w.e.bx, w.e.bz), { i, h: w.h, t: thick(w) });
  }

  const endNeedsCap = (wIndex: number, h: number, k: string): boolean => {
    const own = thick(live[wIndex]!);
    const hits = at.get(k) ?? [];
    let maxOther = 0;
    let others = 0;
    for (const hit of hits) {
      if (hit.i === wIndex) continue;
      // A thinner neighbor leaves the outer part of this end open
      if (hit.t < own - 1e-6) continue;
      others++;
      if (hit.h > maxOther) maxOther = hit.h;
    }
    // Plan-free end (no other live wall at this vertex)
    if (others === 0) return true;
    // Neighbor(s) exist but shorter — upper side is exposed
    return h > maxOther + ENDCAP_HEIGHT_MISMATCH_EPS_M;
  };

  return live.map((w, i) => {
    if (w.h < 0.15) return { capA: false, capB: false };
    return {
      capA: endNeedsCap(i, w.h, vertKey(w.e.ax, w.e.az)),
      capB: endNeedsCap(i, w.h, vertKey(w.e.bx, w.e.bz)),
    };
  });
}

function edgeLen(w: LiveWall): number {
  return Math.hypot(w.e.bx - w.e.ax, w.e.bz - w.e.az);
}

function edgeMid(w: LiveWall): { x: number; z: number } {
  return { x: (w.e.ax + w.e.bx) * 0.5, z: (w.e.az + w.e.bz) * 0.5 };
}

function carveHangDoorways(live: LiveWall[]): {
  maxBottomGap: number;
  doorwayEdges: number;
} {
  const hangIdx: number[] = [];
  for (let i = 0; i < live.length; i++) {
    if (live[i]!.down && live[i]!.fullH > DOOR_HEIGHT_M + 0.2) {
      hangIdx.push(i);
    }
  }
  if (hangIdx.length === 0) return { maxBottomGap: 0, doorwayEdges: 0 };

  const vertOf = (w: LiveWall, end: 'A' | 'B') =>
    end === 'A' ? vertKey(w.e.ax, w.e.az) : vertKey(w.e.bx, w.e.bz);

  const at = new Map<string, number[]>();
  for (const i of hangIdx) {
    const w = live[i]!;
    for (const end of ['A', 'B'] as const) {
      const k = vertOf(w, end);
      const arr = at.get(k);
      if (arr) arr.push(i);
      else at.set(k, [i]);
    }
  }

  const seen = new Set<number>();
  const components: number[][] = [];
  for (const seed of hangIdx) {
    if (seen.has(seed)) continue;
    const comp: number[] = [];
    const q = [seed];
    seen.add(seed);
    while (q.length) {
      const i = q.pop()!;
      comp.push(i);
      const w = live[i]!;
      for (const end of ['A', 'B'] as const) {
        for (const j of at.get(vertOf(w, end)) ?? []) {
          if (seen.has(j) || !live[j]!.down) continue;
          seen.add(j);
          q.push(j);
        }
      }
    }
    components.push(comp);
  }

  let doorwayEdges = 0;
  for (const comp of components) {
    if (comp.length === 0) continue;
    let cx = 0;
    let cz = 0;
    for (const i of comp) {
      const m = edgeMid(live[i]!);
      cx += m.x;
      cz += m.z;
    }
    cx /= comp.length;
    cz /= comp.length;
    const ordered = [...comp].sort((ia, ib) => {
      const ma = edgeMid(live[ia]!);
      const mb = edgeMid(live[ib]!);
      return (
        Math.atan2(ma.z - cz, ma.x - cx) - Math.atan2(mb.z - cz, mb.x - cx)
      );
    });

    let totalArc = 0;
    for (const i of ordered) totalArc += edgeLen(live[i]!);
    if (totalArc < 0.4) continue;

    let mode: 'door' | 'seal' = 'door';
    let run = 0;
    for (const i of ordered) {
      const w = live[i]!;
      const len = edgeLen(w);
      if (mode === 'door') {
        const lintel = w.fullH - DOOR_HEIGHT_M;
        if (lintel >= 0.15) {
          w.h = lintel;
          w.bottomGap = DOOR_HEIGHT_M;
          doorwayEdges++;
        } else {
          w.h = 0;
          w.bottomGap = w.fullH;
          doorwayEdges++;
        }
        run += len;
        if (run >= DOOR_WIDTH_M) {
          mode = 'seal';
          run = 0;
        }
      } else {
        w.h = w.fullH;
        w.bottomGap = 0;
        run += len;
        if (run >= MAX_SEAL_ARC_M) {
          mode = 'door';
          run = 0;
        }
      }
    }
    if (!ordered.some((i) => live[i]!.bottomGap >= DOOR_HEIGHT_M - 1e-6)) {
      const longest = ordered.reduce((a, b) =>
        edgeLen(live[a]!) >= edgeLen(live[b]!) ? a : b
      );
      const w = live[longest]!;
      const lintel = w.fullH - DOOR_HEIGHT_M;
      w.h = lintel >= 0.15 ? lintel : 0;
      w.bottomGap = lintel >= 0.15 ? DOOR_HEIGHT_M : w.fullH;
      doorwayEdges++;
    }
  }

  let maxBottomGap = 0;
  for (const w of live) {
    if (w.down) maxBottomGap = Math.max(maxBottomGap, w.bottomGap);
  }
  return { maxBottomGap, doorwayEdges };
}

/** Walls below a corridor end this far under its surface, inside the slab. */
const WALL_TUCK_M = 0.25;
/** Corner walls reach out by up to this much more than their thickness. */
const MITER_REACH = 1.8;
/** A wall that enters a corridor is cut into pieces about this long. */
const WALL_PIECE_M = 0.5;
/**
 * Shapes to try, in order, for a piece that would enter a corridor. `overlap`
 * is how far it may reach over the corridor's outer edge. The last one is a thin
 * rail that leaves the middle 4.2 m of a 5.6 m corridor clear.
 */
const WALL_FITS = [
  { thickness: HY5_WALL_T, overlap: 0.35 },
  { thickness: 0.8, overlap: 0.35 },
  { thickness: 0.2, overlap: 0.35 },
  { thickness: 0.2, overlap: 0.7 },
] as const;

/** True when the wall stands beneath the climbing part of another corridor. */
function isUnderRamp(
  w: LiveWall,
  paths: readonly CorridorPath[],
  own: CorridorPath | undefined
): boolean {
  if (w.down) return false;
  const { e } = w;
  const n = unit(e.intoX, e.intoZ);
  const mid = edgeMid(w);
  const y = (e.y0 + e.y1) * 0.5;
  for (const path of paths) {
    if (path === own) continue;
    const st = path.stations;
    const a = st[0]!.y;
    const b = st[st.length - 1]!.y;
    for (const out of [0, 0.25]) {
      const floor = corridorFloorYAt(path, mid.x - n.x * out, mid.z - n.z * out);
      if (floor == null || floor < y + 0.1) continue;
      if (floor > Math.min(a, b) + 0.05 && floor < Math.max(a, b) - 0.05) {
        return true;
      }
    }
  }
  return false;
}

/** Heights of the part of `w` between `t0` and `t1`. */
function endHeights(w: LiveWall, t0: number, t1: number): Partial<LiveWall> {
  if (w.hA == null || w.hB == null) return {};
  const at = (t: number) => w.hA! + (w.hB! - w.hA!) * t;
  const hA = at(t0);
  const hB = at(t1);
  return { h: Math.max(hA, hB), hA, hB };
}

/** Shape a built wall's top to its two end heights. */
export function slopeWallTop(geo: BufferGeo, w: LiveWall): void {
  const pos = geo.getAttribute('position');
  if (!pos || w.hA == null || w.hB == null) return;
  const { e } = w;
  const dx = e.bx - e.ax;
  const dz = e.bz - e.az;
  const len2 = dx * dx + dz * dz || 1e-12;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const t = Math.max(0, Math.min(1, ((x - e.ax) * dx + (z - e.az) * dz) / len2));
    const base = e.y0 + (e.y1 - e.y0) * t;
    if (pos.getY(i) - base < w.h * 0.5) continue;
    pos.setXYZ(i, x, base + w.hA + (w.hB - w.hA) * t, z);
  }
  geo.computeVertexNormals?.();
}

function corridorsNear(
  w: LiveWall,
  paths: ReadonlyMap<number, CorridorPath>
): CorridorPath[] {
  const reach = edgeLen(w) * 0.5 + HY5_WALL_T * MITER_REACH;
  const mid = edgeMid(w);
  const near: CorridorPath[] = [];
  for (const path of paths.values()) {
    if (corridorFloorYAt(path, mid.x, mid.z, 1, false, reach) != null) {
      near.push(path);
    }
  }
  return near;
}

/**
 * Same rule as `tuckUnderCorridors`, on the built geometry: corner joins push
 * vertices out past the wall's own footprint.
 */
export function tuckGeometryUnderCorridors(
  geo: BufferGeo,
  w: LiveWall,
  paths: ReadonlyMap<number, CorridorPath>
): void {
  const pos = geo.getAttribute('position');
  if (!pos || w.down) return;
  const near = corridorsNear(w, paths);
  if (near.length === 0) return;
  const base = Math.max(w.e.y0, w.e.y1);
  let moved = false;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    for (const path of near) {
      const floor = corridorFloorYAt(path, x, z, 1, false, 0);
      if (floor == null || floor < base + FLOOR_H) continue;
      if (pos.getY(i) <= floor - WALL_TUCK_M) continue;
      pos.setXYZ(i, x, floor - WALL_TUCK_M, z);
      moved = true;
    }
  }
  if (moved) geo.computeVertexNormals?.();
}

/**
 * Lower a wall that stands under a corridor so its top ends inside the slab. On
 * a ramp the top would otherwise come through the floor as a row of steps.
 */
function tuckUnderCorridors(w: LiveWall, paths: readonly CorridorPath[]): LiveWall {
  if (w.down) return w;
  const { e } = w;
  const n = unit(e.intoX, e.intoZ);
  let h = w.h;
  for (const along of [0, 0.5, 1]) {
    const y = e.y0 + (e.y1 - e.y0) * along;
    for (const deep of [0, 0.25, 0.5, 0.75, 1]) {
      const x = e.ax + (e.bx - e.ax) * along - n.x * HY5_WALL_T * deep;
      const z = e.az + (e.bz - e.az) * along - n.z * HY5_WALL_T * deep;
      for (const path of paths) {
        const floor = corridorFloorYAt(path, x, z, 1, false, 0);
        if (floor == null || floor < y + FLOOR_H) continue;
        h = Math.min(h, floor - WALL_TUCK_M - y);
      }
    }
  }
  if (h >= w.h) return w;
  return w.hA == null || w.hB == null
    ? { ...w, h }
    : { ...w, h, hA: Math.min(w.hA, h), hB: Math.min(w.hB, h) };
}

/** True when the wall's solid footprint stands in a corridor at body height. */
function standsInCorridor(
  w: LiveWall,
  paths: readonly CorridorPath[],
  { thickness, overlap }: (typeof WALL_FITS)[number]
): boolean {
  const { e } = w;
  const n = unit(e.intoX, e.intoZ);
  for (const along of [0, 0.5, 1]) {
    const y = e.y0 + (e.y1 - e.y0) * along;
    // A standing wall is skirted down to the underside of its floor
    const bottom = w.down ? y - w.h : y - FLOOR_H;
    const top = w.down ? y : y + w.h;
    for (const deep of [0, 0.25, 0.5, 0.75, 1]) {
      const x = e.ax + (e.bx - e.ax) * along - n.x * thickness * deep;
      const z = e.az + (e.bz - e.az) * along - n.z * thickness * deep;
      for (const path of paths) {
        const floor = corridorFloorYAt(path, x, z, 1, false, -overlap);
        if (floor == null) continue;
        if (
          top > floor - WALL_TUCK_M + 1e-6 &&
          bottom < floor + CONNECTOR_HEADROOM_M
        ) {
          return true;
        }
      }
    }
  }
  return false;
}

/**
 * Walls stand outside their own floor, so one floor's wall can land inside
 * another corridor at a slightly different height. Cut those walls into short
 * pieces and thin each one until it leaves the corridor open, so the edge stays
 * closed. A piece goes only when its face itself stands in the walkway.
 */
function clearCorridors(
  walls: readonly LiveWall[],
  paths: ReadonlyMap<number, CorridorPath>
): LiveWall[] {
  const out: LiveWall[] = [];
  for (const w of walls) {
    const { e } = w;
    // The owner counts too: on a tight bend its rail can reach back into it
    const near = corridorsNear(w, paths);
    if (near.length === 0) {
      out.push(w);
      continue;
    }
    const count = Math.max(1, Math.round(edgeLen(w) / WALL_PIECE_M));
    const pieces: LiveWall[] = [];
    for (let i = 0; i < count; i++) {
      const at = (t: number) => ({
        x: e.ax + (e.bx - e.ax) * t,
        z: e.az + (e.bz - e.az) * t,
        y: e.y0 + (e.y1 - e.y0) * t,
      });
      const a = at(i / count);
      const b = at((i + 1) / count);
      const piece = tuckUnderCorridors(
        {
          ...w,
          e: { ...e, ax: a.x, az: a.z, bx: b.x, bz: b.z, y0: a.y, y1: b.y },
          ...endHeights(w, i / count, (i + 1) / count),
        },
        near
      );
      if (piece.h < 0.15 || isUnderRamp(piece, near, paths.get(e.ownerId))) {
        continue;
      }
      const fit = WALL_FITS.find((f) => !standsInCorridor(piece, near, f));
      if (!fit) continue;
      pieces.push(
        fit.thickness === HY5_WALL_T
          ? piece
          : { ...piece, thickness: fit.thickness }
      );
    }
    const whole =
      pieces.length === count && pieces.every((p) => p.thickness == null && p.h === w.h);
    if (whole) out.push(w);
    else out.push(...pieces);
  }
  return out;
}

function statsFromLive(
  deck: FloorDeck,
  live: readonly LiveWall[],
  endcaps: readonly LiveWallEndcaps[],
  doorwayEdges: number,
  maxBottomGap: number
): UnionWallStats {
  let liveCount = 0;
  let slopeCand = 0;
  let slopeLive = 0;
  let parapets = 0;
  let hangs = 0;
  let ceilingContacts = 0;
  let maxHang = 0;
  let endcapCount = 0;
  const surfById = new Map(deck.surfaces.map((s) => [s.id, s]));
  for (const e of deck.edges) {
    if (surfById.get(e.ownerId)?.kind === 'slope') slopeCand++;
  }
  for (let i = 0; i < live.length; i++) {
    const w = live[i]!;
    if (w.h < 0.15) continue;
    liveCount++;
    if (endcaps[i]!.capA) endcapCount++;
    if (endcaps[i]!.capB) endcapCount++;
    if (w.kind === 'slope') slopeLive++;
    if (w.down) {
      hangs++;
      maxHang = Math.max(maxHang, w.h, w.fullH);
    } else {
      parapets++;
      if (w.h > WALL_DEFAULT_H + 0.5) ceilingContacts++;
    }
  }
  return {
    deckEdges: deck.edges.length,
    liveWalls: liveCount,
    storyEdges: deck.edges.length,
    storyWalls: liveCount,
    slopeRailSegs: slopeCand,
    slopeWalls: slopeLive,
    maxBottomGap,
    maxHang,
    parapets,
    hangs,
    ceilingContacts,
    doorwayEdges,
    endcaps: endcapCount,
  };
}

/**
 * One selection pass for visual + collision + diagnostics.
 */
export function selectLiveWalls(
  d: Hy5Dungeon,
  deck?: FloorDeck
): LiveWallSet {
  const deckUse = deck ?? buildFloorDeck(d);
  const surfById = new Map(deckUse.surfaces.map((s) => [s.id, s]));
  let walls: LiveWall[] = [];

  for (const e of deckUse.edges) {
    const kind = surfById.get(e.ownerId)?.kind;
    if (!deckEdgeTouchesVoid(e, deckUse.surfaces, VOID_PROBE_M, deckUse.paths))
      continue;
    const drop = wallDropFromDeck(
      e,
      deckUse.surfaces,
      WALL_MAX_H,
      WALL_DEFAULT_H,
      deckUse.paths
    );
    // Under a level deck the top stays level, so a ramp's rail gets a height at
    // each end. Everywhere else the top runs along with the floor.
    const climbs = Math.abs(e.y1 - e.y0) > 0.01;
    const ends =
      climbs && drop.topY != null
        ? {
            hA: Math.max(0.02, Math.min(WALL_MAX_H, drop.topY - e.y0)),
            hB: Math.max(0.02, Math.min(WALL_MAX_H, drop.topY - e.y1)),
          }
        : null;
    const h = ends ? Math.max(ends.hA, ends.hB) : drop.h;
    if (h < 0.15) continue;
    const n = unit(e.intoX, e.intoZ);
    walls.push({
      e,
      h,
      ...ends,
      fullH: h,
      floorBelowY: drop.floorBelowY,
      down: drop.down,
      bottomGap: 0,
      kind,
      intoAX: n.x,
      intoAZ: n.z,
      intoBX: n.x,
      intoBZ: n.z,
    });
  }

  const { maxBottomGap, doorwayEdges } = carveHangDoorways(walls);
  walls = clearCorridors(walls, deckUse.paths);
  applyMiterIntos(walls);
  const endcaps = markExposedEndcaps(walls);
  const stats = statsFromLive(
    deckUse,
    walls,
    endcaps,
    doorwayEdges,
    maxBottomGap
  );
  return { deck: deckUse, walls, endcaps, stats };
}
