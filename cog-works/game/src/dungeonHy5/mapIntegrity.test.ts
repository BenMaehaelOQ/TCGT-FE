/**
 * Every connector can be walked end to end, on the layout and on the real
 * collision mesh. Seeds are arbitrary; most of them failed before this check.
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  buildMeshCollisionWorld,
  disposeMeshCollisionWorld,
  initMeshCollision,
  MESH_GROUP_FLOOR,
  meshRaycast,
} from '../world/meshCollision';
import { generateHy5Dungeon } from './generate';
import { findMapFaults, floorsConflict, unreachableRooms } from './mapIntegrity';
import { buildUnifiedHy5Mesh } from './mesh/build';
import type { THREE_NS } from './mesh/three';
import type { PathStation } from './path/types';
import type { Hy5Dungeon, Room } from './types';

/** Fighter height; rays below it must travel a corridor without a hit. */
const BODY_M = 1.7;

type P = { x: number; y: number; z: number };

function lanePoint(S: PathStation, lane: number, h: number): P {
  return {
    x: S.c.x + (S.L.x - S.c.x) * lane,
    y: S.y + h,
    z: S.c.z + (S.L.z - S.c.z) * lane,
  };
}

/** Walk three lanes of every corridor on the collision mesh; list what stops it. */
function walkCorridors(d: Hy5Dungeon): string[] {
  const mesh = buildUnifiedHy5Mesh(d, THREE as unknown as THREE_NS)!;
  const world = buildMeshCollisionWorld(
    mesh.collisionFloorMesh as unknown as THREE.Mesh,
    mesh.collisionWallMesh as unknown as THREE.Mesh
  )!;
  const stops: string[] = [];
  for (const [id, path] of d.paths!) {
    for (const lane of [-0.5, 0, 0.5]) {
      for (let i = 0; i < path.stations.length - 1; i++) {
        const a = path.stations[i]!;
        const b = path.stations[i + 1]!;
        const at = `seed ${d.seed} corridor ${id} lane ${lane} station ${i}`;
        for (const h of [0.6, 1.2, BODY_M]) {
          const hit = meshRaycast(world, lanePoint(a, lane, h), lanePoint(b, lane, h));
          if (hit) stops.push(`${at}: blocked at height ${h}`);
        }
        if (meshRaycast(world, lanePoint(a, lane, 0.3), lanePoint(a, lane, BODY_M))) {
          stops.push(`${at}: low ceiling`);
        }
        // A ray can slip between two triangles, so a few close ones share the vote
        const floor = [0, 0.04, -0.04].some((o) => {
          const p = lanePoint(a, lane, 0.5);
          const from = { x: p.x + o, y: p.y, z: p.z + o * 0.7 };
          const hit = meshRaycast(
            world,
            from,
            { ...from, y: from.y - 1 },
            MESH_GROUP_FLOOR
          );
          return hit != null && Math.abs(hit.y - a.y) < 0.3;
        });
        if (!floor) stops.push(`${at}: no floor`);
      }
    }
  }
  disposeMeshCollisionWorld(world);
  return stops;
}

describe('map integrity', () => {
  it('floors may share plan space only when level or a body apart', () => {
    expect(floorsConflict(0, 0)).toBe(false);
    expect(floorsConflict(0, 0.1)).toBe(false);
    expect(floorsConflict(0, 1)).toBe(true);
    expect(floorsConflict(1, 0)).toBe(true);
    expect(floorsConflict(0, 6.25)).toBe(false);
  });

  it('reports rooms that no corridor leads to', () => {
    const room = (id: number) => ({ id, kind: 'open' }) as Room;
    const link = { id: 9, kind: 'corridor', linkA: 0, linkB: 1 } as Room;
    expect(unreachableRooms([room(0), room(1), link])).toEqual([]);
    expect(unreachableRooms([room(0), room(1), room(2), link])).toEqual([2]);
  });

  it('no layout has a blocked, steep or missing connector', () => {
    for (let seed = 1; seed <= 40; seed++) {
      expect(findMapFaults(generateHy5Dungeon(seed)), `seed ${seed}`).toEqual([]);
    }
  }, 120_000);

  it('every corridor can be walked on the collision mesh', async () => {
    await initMeshCollision();
    for (const seed of [1, 2, 3, 5, 7, 8, 42, 60, 80, 99, 1234, 3635542151]) {
      expect(walkCorridors(generateHy5Dungeon(seed))).toEqual([]);
    }
  }, 120_000);
});
