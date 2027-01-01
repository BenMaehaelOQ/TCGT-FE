/**
 * Map integrity — void gate must keep walls; fat bury must not return.
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { generateHy5Dungeon } from '../generate';
import { buildFloorDeck } from '../floorDeck';
import {
  COPLANAR_JOIN_M,
  CORRIDOR_Y_HW_SLACK,
  HY5_LOFT_WIDTH_SAMPLES,
} from '../config';
import { buildHy5Walls } from './walls';
import { buildUnifiedHy5Mesh } from './build';
import { isCorridor } from '../types';
import { buildHy5Floors } from './floors';
import { selectLiveWalls } from './liveWalls';
import { mergeGeometries } from './three';

describe('hy5 map integrity (void gate keeps walls)', () => {
  it('void contract is unitless hw + tight coplanar (not meters-as-slack)', () => {
    expect(CORRIDOR_Y_HW_SLACK).toBe(1);
    // Coplanar is a ΔY band — tracks vertical scale, not plan
    expect(COPLANAR_JOIN_M).toBeCloseTo(0.22 * 1.25, 5);
  });

  it('visual walls are upright shells (no free-end cylinders, no 5u join)', () => {
    expect(HY5_LOFT_WIDTH_SAMPLES).toBe(7);
  });

  it('collision: floors+crowns for plant; rim slabs for lateral', () => {
    const d = generateHy5Dungeon(42, { levels: 3 });
    const deck = buildFloorDeck(d);
    const live = selectLiveWalls(d, deck);
    const floorParts = buildHy5Floors(THREE as never, d);
    const walls = buildHy5Walls(THREE as never, d, deck, live);
    const floorsMerged = mergeGeometries(THREE as never, floorParts, {
      weld: true,
      weldEps: 1e-3,
    });
    const wallsMerged = mergeGeometries(THREE as never, walls.geos, {
      weld: true,
      weldEps: 1e-3,
    });
    expect(floorsMerged).toBeTruthy();
    expect(wallsMerged).toBeTruthy();
    // Free-end plugs seal paper end faces for Trimesh lateral
    expect(walls.endcapPlugs.length).toBeGreaterThan(0);
    expect(walls.stats.endcaps).toBeGreaterThan(0);
    expect(walls.endcapPlugs.length).toBe(walls.stats.endcaps);
    expect(walls.collisionSlabs.length).toBeGreaterThan(100);
    expect(walls.collisionCrowns.length).toBeGreaterThan(50);

    const built = buildUnifiedHy5Mesh(d, THREE as never)!;
    const visF = floorsMerged!.getAttribute('position')!;
    const collF = built.collisionFloorMesh.geometry.getAttribute('position')!;
    const collW = built.collisionWallMesh.geometry.getAttribute('position')!;
    // Plant floors include parapet crowns → more verts than pad floors alone
    expect(collF.count).toBeGreaterThan(visF.count);
    expect(collW.count).toBeGreaterThan(100);
    expect(built.collisionTriCount).toBeGreaterThan(1000);
  });

  it('seed 42 live wall segment count is frozen (void/select must not drift)', () => {
    // Baseline after cut-off-lobe void fix (exterior-only bury). ±1 = regression.
    // Counts the pieces left after rims are cut at doorways and under corridors
    const SEED42_LIVE = 682;
    const d = generateHy5Dungeon(42, { levels: 3 });
    const walls = buildHy5Walls(THREE as never, d);
    expect(walls.stats.liveWalls).toBe(SEED42_LIVE);
    expect(walls.geos.length).toBe(SEED42_LIVE);
  });

  it('corridor paths keep full station runs (no loft clip in mesh)', () => {
    const d = generateHy5Dungeon(42, { levels: 3 });
    for (const c of d.rooms.filter(isCorridor)) {
      const path = d.paths?.get(c.id);
      expect(path).toBeTruthy();
      expect(path!.stations.length).toBeGreaterThanOrEqual(4);
      expect(path!.gradeT0).toBeGreaterThan(0.02);
      expect(path!.gradeT1).toBeLessThan(0.98);
    }
  });

  it('unified mesh builds visual + slab collision twin', () => {
    const d = generateHy5Dungeon(42, { levels: 3 });
    const mesh = buildUnifiedHy5Mesh(d, THREE as never);
    expect(mesh).not.toBeNull();
    expect(mesh!.triCount).toBeGreaterThan(4_000);
    expect(mesh!.wallStats.liveWalls).toBeGreaterThan(100);
    expect(mesh!.collisionMesh).toBeTruthy();
    expect(mesh!.collisionFloorMesh).toBeTruthy();
    expect(mesh!.collisionWallMesh).toBeTruthy();
    expect(mesh!.collisionTriCount).toBeGreaterThan(1_000);
    expect(mesh!.wallStats.liveWalls).toBeGreaterThan(400);
  });
});
