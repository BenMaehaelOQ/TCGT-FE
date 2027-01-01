/**
 * Hy5 floors: open pads + corridor ribbons + mouth seals.
 *
 * Open pads = smooth outline prism (no grid bite — that caused holes / jagged walls).
 * Mouth easement = walls void-mask into corridor floors (floorDeck), not pad CSG.
 * Corridor loft owns coplanar hall band.
 *
 * FreeRim sits ~1m past the open outline so grade/walls don't fin the pad.
 * That leaves a thin plant/collision gap at slope↔room joints — **mouth seals**
 * are short widened lofts across freeRim that overlap pad + corridor.
 *
 * **Integrity:** do not clip loft, snap mouths, or mutate pad rims here.
 * Lighting weld is presentation-only in mesh/build.ts — never change shape.
 */
import { FLOOR_H, SEGMENT_WORLD_M } from '../config';
import { resampleByArcLength } from '../../dungeonHy4/densify';
import { pointInPoly } from '../geom2';
import {
  buildCorridorPath,
  type CorridorPath,
  type PathStation,
} from '../path';
import type { Hy5Dungeon, Pt, Room } from '../types';
import { isCorridor, isOpen } from '../types';
import { extrudeFloorPrism, extrudeRibbonLoft } from './extrude';
import type { BufferGeo, THREE_NS } from './three';

/** |ΔY| under this → corridor and pad treated as coplanar (diagnostics / future). */
export const FLOOR_COPLANAR_EPS_M = 0.08;

/** Extra half-width beyond station L/R so the seal covers ribbon edge holes. */
export const MOUTH_SEAL_EXTRA_HW_M = 0.45;

/** @deprecated import from `../path` — re-export for one-release stability */
export { corridorFloorYAt } from '../path';

/**
 * Floor rings for an open room: always the smooth outline.
 * (Grid pad−corridor CSG was abandoned — holes, jagged walls, orphan stubs.)
 */
export function ownedOpenFloorRings(
  room: Pick<Room, 'outline' | 'y'>,
  _corridors?: readonly CorridorPath[]
): Pt[][] {
  if (room.outline.length < 3) return [];
  const rim = resampleByArcLength(room.outline, SEGMENT_WORLD_M, true);
  return [rim.map((p) => ({ x: p.x, z: p.z }))];
}

export function openHasCoplanarCorridorMouth(
  outline: readonly Pt[],
  padY: number,
  corridors: readonly CorridorPath[],
  coplanarEps = FLOOR_COPLANAR_EPS_M
): boolean {
  for (const path of corridors) {
    for (const S of path.stations) {
      if (Math.abs(S.y - padY) > coplanarEps) continue;
      if (pointInPoly(S.c.x, S.c.z, outline)) return true;
    }
  }
  return false;
}

function widenStation(S: PathStation, extraHw: number): PathStation {
  // L is −n side, R is +n side of path
  return {
    ...S,
    L: {
      x: S.L.x - S.nx * extraHw,
      z: S.L.z - S.nz * extraHw,
    },
    R: {
      x: S.R.x + S.nx * extraHw,
      z: S.R.z + S.nz * extraHw,
    },
    hw: S.hw + extraHw,
  };
}

/**
 * Short widened loft across freeRim — seals pad↔corridor plant holes.
 * freeRimIdx is station 1 (A) or n-2 (B).
 */
export function buildMouthSealLoft(
  THREE: THREE_NS,
  stations: readonly PathStation[],
  freeRimIdx: number,
  extraHw = MOUTH_SEAL_EXTRA_HW_M
): BufferGeo | null {
  // The corridor's own rows, so the seal turns and climbs exactly as it does.
  // A straight, flat patch stood out as a ledge over a ramp that drops away.
  const rows = stations.slice(Math.max(0, freeRimIdx - 1), freeRimIdx + 2);
  if (rows.length < 2) return null;
  return extrudeRibbonLoft(
    THREE,
    rows.map((S) => widenStation(S, extraHw))
  );
}

export function buildHy5Floors(
  THREE: THREE_NS,
  d: Hy5Dungeon
): BufferGeo[] {
  const out: BufferGeo[] = [];

  for (const c of d.rooms) {
    if (isOpen(c) && c.outline.length >= 3) {
      const rim = resampleByArcLength(c.outline, SEGMENT_WORLD_M, true);
      const g = extrudeFloorPrism(THREE, rim, c.y - FLOOR_H, FLOOR_H);
      if (g) out.push(g);
      continue;
    }
    if (!isCorridor(c) || !c.spine) continue;
    // Prefer once-baked path from generate; fallback for tests without bake
    const path = d.paths?.get(c.id) ?? buildCorridorPath(c, d);
    if (!path || path.stations.length < 2) continue;
    const g = extrudeRibbonLoft(THREE, path.stations);
    if (g) out.push(g);

    // Seal freeRim mouths (A = index 1, B = n-2) — pad outline stops short of freeRim
    if (path.stations.length >= 4) {
      const sealA = buildMouthSealLoft(THREE, path.stations, 1);
      if (sealA) out.push(sealA);
      const sealB = buildMouthSealLoft(
        THREE,
        path.stations,
        path.stations.length - 2
      );
      if (sealB) out.push(sealB);
    }
  }
  return out;
}
