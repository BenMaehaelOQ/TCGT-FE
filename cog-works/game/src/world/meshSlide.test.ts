import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  buildMeshCollisionWorld,
  disposeMeshCollisionWorld,
  initMeshCollision,
  meshSlideMove,
} from './meshCollision';

describe('fast moves against hollow walls', () => {
  beforeAll(() => initMeshCollision());

  // Diagonal walls slipped past the old "between two faces" guard
  it.each([0, 20, 45])('a blast cannot enter a wall turned %i°', (deg) => {
    const floor = new THREE.Mesh(new THREE.BoxGeometry(60, 1, 60));
    floor.position.y = -0.5;
    const wall = new THREE.Mesh(new THREE.BoxGeometry(40, 4, 1.875));
    wall.position.y = 2;
    wall.rotation.y = (deg * Math.PI) / 180;
    const cw = buildMeshCollisionWorld(floor, wall)!;
    const nx = Math.sin(wall.rotation.y);
    const nz = Math.cos(wall.rotation.y);

    for (const fps of [60, 30, 20]) {
      for (let start = 1.5; start < 3.5; start += 0.17) {
        const step = 36 / fps;
        let p = { x: nx * start, z: nz * start };
        for (let i = 0; i < fps; i++) {
          p = meshSlideMove(cw, p.x, p.z, -nx * step, -nz * step, 0, 0.35, false);
        }
        expect(p.x * nx + p.z * nz).toBeGreaterThan(1.875 / 2 + 0.2);
      }
    }
    disposeMeshCollisionWorld(cw);
  });
});
