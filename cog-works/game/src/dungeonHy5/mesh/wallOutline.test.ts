/**
 * Walls follow the outside of the merged floors: none under a ramp,
 * only low rails under a corridor, none in a doorway, and none standing where a fighter walks.
 */
import { describe, expect, it } from 'vitest';
import { COPLANAR_JOIN_M, FLOOR_H, HY5_WALL_T } from '../config';
import { buildFloorDeck } from '../floorDeck';
import { generateHy5Dungeon } from '../generate';
import { selectLiveWalls, type LiveWall } from './liveWalls';
import { buildFootprints } from './wallOutline';

const BODY_M = 1.7;
/** Walls between floors that nearly touch keep this much depth regardless. */
const SLIVER_M = 0.15;

/** A point of the wall's plan: `t` along it, `k` of its depth outside the floor. */
function planPoint(w: LiveWall, t: number, k: number) {
  const { e } = w;
  const ix = w.intoAX * (1 - t) + w.intoBX * t;
  const iz = w.intoAZ * (1 - t) + w.intoBZ * t;
  return {
    x: e.ax + (e.bx - e.ax) * t - ix * HY5_WALL_T * k,
    y: e.y0 + (e.y1 - e.y0) * t,
    z: e.az + (e.bz - e.az) * t - iz * HY5_WALL_T * k,
    depth: Math.hypot(ix, iz) * HY5_WALL_T * k,
  };
}

describe('wall outline', () => {
  const maps = [1, 7, 42, 2185027118].map((seed) => {
    const d = generateHy5Dungeon(seed);
    const deck = buildFloorDeck(d);
    return {
      seed,
      deck,
      floors: buildFootprints(d, deck),
      walls: selectLiveWalls(d, deck).walls,
    };
  });

  it('no wall stands in the walking space of a floor', () => {
    const found: string[] = [];
    for (const { seed, floors, walls } of maps) {
      for (const w of walls) {
        for (const t of [0.1, 0.5, 0.9]) {
          for (const k of [0.25, 0.6, 1]) {
            const p = planPoint(w, t, k);
            if (p.depth < SLIVER_M) continue;
            const top = w.down ? p.y : p.y + w.h;
            const bottom = w.down ? p.y - w.h : p.y - FLOOR_H;
            for (const f of floors) {
              const y = f.at(p.x, p.z);
              if (y == null) continue;
              // Hanging walls stand in the room below on purpose
              if (w.down && f.isRoom && y < p.y - COPLANAR_JOIN_M) continue;
              if (top > y + 0.05 && bottom < y + BODY_M) {
                found.push(`seed ${seed}: wall of ${w.e.ownerId} in floor ${f.id}`);
              }
            }
          }
        }
      }
    }
    expect(found).toEqual([]);
  });

  it('nothing stands under a ramp, and rails stay well below a corridor', () => {
    const found: string[] = [];
    for (const { seed, floors, walls } of maps) {
      for (const w of walls) {
        if (w.down) continue;
        const p = planPoint(w, 0.5, 0);
        const above = floors
          .filter((f) => f.id !== w.e.ownerId)
          .map((f) => ({ f, y: f.at(p.x, p.z, f.isRoom ? 0.4 : 0.3) }))
          .filter((o) => o.y != null && o.y > p.y + COPLANAR_JOIN_M)
          .sort((a, b) => a.y! - b.y!);
        // A room and its corridor at one height are one floor overhead
        const lowest = above.filter((o) => o.y! - above[0]!.y! < COPLANAR_JOIN_M);
        if (lowest.length === 0 || lowest.some((o) => o.f.isRoom)) continue;
        const gap = lowest[0]!.y! - FLOOR_H - (p.y + w.h);
        if (lowest.some((o) => o.f.isRamp) || gap < 1) {
          found.push(`seed ${seed}: wall of ${w.e.ownerId} under ${lowest[0]!.f.id}`);
        }
      }
    }
    expect(found).toEqual([]);
  });

  it('every open edge away from ramps has a wall', () => {
    for (const { seed, deck, floors, walls } of maps) {
      let open = 0;
      let walled = 0;
      for (const e of deck.edges) {
        const n = Math.hypot(e.intoX, e.intoZ) || 1;
        const x = (e.ax + e.bx) / 2;
        const z = (e.az + e.bz) / 2;
        const y = (e.y0 + e.y1) / 2;
        const outX = x - (e.intoX / n) * 0.05;
        const outZ = z - (e.intoZ / n) * 0.05;
        const joined = floors.some((f) => {
          const at = f.at(outX, outZ);
          return at != null && Math.abs(at - y) < 0.3;
        });
        // Close above or below a corridor there is no room for one either
        const noRoom = floors.some((f) => {
          if (f.isRoom || f.id === e.ownerId) return false;
          const at = f.at(x, z, 0.5);
          if (at == null || Math.abs(at - y) <= 0.3) return false;
          return f.isRamp || Math.abs(at - y) < 5;
        });
        if (joined || noRoom) continue;
        open++;
        const has = walls.some((w) => {
          if (w.e.ownerId !== e.ownerId) return false;
          const dx = w.e.bx - w.e.ax;
          const dz = w.e.bz - w.e.az;
          const t = ((x - w.e.ax) * dx + (z - w.e.az) * dz) / (dx * dx + dz * dz);
          const c = Math.max(0, Math.min(1, t));
          return Math.hypot(x - w.e.ax - dx * c, z - w.e.az - dz * c) < 0.13;
        });
        if (has) walled++;
      }
      expect(open, `seed ${seed}`).toBeGreaterThan(200);
      expect(walled / open, `seed ${seed}: ${walled}/${open}`).toBeGreaterThan(0.99);
    }
  });
});
