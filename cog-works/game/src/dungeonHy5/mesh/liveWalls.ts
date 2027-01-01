/**
 * The one list of walls that both the visible and the collision mesh use.
 *
 * Merged outline (wallOutline.ts) → hang doorways → corner joins → depth that
 * fits the space outside → exposed ends.
 */
import {
  DOOR_HEIGHT_M,
  DOOR_WIDTH_M,
  MAX_SEAL_ARC_M,
  WALL_DEFAULT_H,
} from '../config';
import { buildFloorDeck, type DeckEdge, type FloorDeck } from '../floorDeck';
import type { Hy5Dungeon } from '../types';
import { miterInto } from './extrude';
import type { BufferGeo } from './three';
import {
  buildFootprints,
  cornerKey,
  cutRims,
  fitDepths,
  wallHeights,
} from './wallOutline';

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
  /**
   * Corner vectors at A and B, toward the floor. Their length is how far the
   * wall reaches outside it there, in units of `HY5_WALL_T`.
   */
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
};

export type LiveWallEndcaps = { capA: boolean; capB: boolean };

export type LiveWallSet = {
  deck: FloorDeck;
  walls: LiveWall[];
  endcaps: LiveWallEndcaps[];
  stats: UnionWallStats;
};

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
    add(cornerKey(e.ax, e.y0, e.az), { i, end: 'A' });
    add(cornerKey(e.bx, e.y1, e.bz), { i, end: 'B' });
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
  type End = { i: number; h: number; down: boolean };
  const ends = live.map((w, i) => ({
    a: { i, h: w.hA ?? w.h, down: w.down },
    b: { i, h: w.hB ?? w.h, down: w.down },
    keyA: cornerKey(w.e.ax, w.e.y0, w.e.az),
    keyB: cornerKey(w.e.bx, w.e.y1, w.e.bz),
  }));
  const at = new Map<string, End[]>();
  const add = (k: string, end: End) => {
    const arr = at.get(k);
    if (arr) arr.push(end);
    else at.set(k, [end]);
  };
  ends.forEach(({ a, b, keyA, keyB }, i) => {
    if (live[i]!.h < 0.15) return;
    add(keyA, a);
    add(keyB, b);
  });

  const exposed = (end: End, k: string): boolean => {
    let tallest = -Infinity;
    for (const other of at.get(k) ?? []) {
      // A wall going up does not cover one hanging down, and the reverse
      if (other.i === end.i || other.down !== end.down) continue;
      tallest = Math.max(tallest, other.h);
    }
    return end.h > tallest + ENDCAP_HEIGHT_MISMATCH_EPS_M;
  };

  return ends.map(({ a, b, keyA, keyB }, i) =>
    live[i]!.h < 0.15
      ? { capA: false, capB: false }
      : { capA: exposed(a, keyA), capB: exposed(b, keyB) }
  );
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
    end === 'A'
      ? cornerKey(w.e.ax, w.e.y0, w.e.az)
      : cornerKey(w.e.bx, w.e.y1, w.e.bz);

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
  const floors = buildFootprints(d, deckUse);
  const all: LiveWall[] = cutRims(deckUse, floors).map(({ e, rule }) => {
    const n = unit(e.intoX, e.intoZ);
    const heights = wallHeights(e, rule);
    return {
      e,
      ...heights,
      fullH: heights.h,
      floorBelowY: rule.kind === 'down' ? rule.floorY : null,
      down: rule.kind === 'down',
      bottomGap: 0,
      kind: surfById.get(e.ownerId)?.kind,
      intoAX: n.x,
      intoAZ: n.z,
      intoBX: n.x,
      intoBZ: n.z,
    };
  });

  const { maxBottomGap, doorwayEdges } = carveHangDoorways(all);
  const walls = all.filter((w) => w.h >= 0.15);
  applyMiterIntos(walls);
  fitDepths(walls, floors);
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
