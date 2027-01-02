import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  THREE_LANE_MAP as MAP,
  WalkMap,
  advance,
  groundClearance,
  lanePath,
  overVoid,
  pathLength,
  standing,
  voidDepth,
  type LaneId,
  type Point,
  type Structure,
} from './index';
import { acrossMid, acrossRiver, turn } from './threeLaneMap';

const R = 0.6;
const LANES: LaneId[] = ['top', 'mid', 'bot'];
const walk = new WalkMap(MAP);
const solid = standing(MAP);
/** -0 and 0 are the same place. */
const key = (a: Point) => `${a.x + 0},${a.z + 0}`;
const keys = (list: readonly Point[]) => list.map(key).sort();
const walked = (from: Point, to: Point) =>
  pathLength(from, walk.findPath(from, to, R, solid));

describe('fairness', () => {
  it('has the same ground for both teams and on both sides of mid', () => {
    for (let x = -99.5; x < 100; x += 1.5) {
      for (let z = -99.5; z < 100; z += 1.5) {
        const c = groundClearance(MAP, x, z);
        for (const image of [turn, acrossRiver, acrossMid]) {
          const q = image({ x, z });
          expect(groundClearance(MAP, q.x, q.z)).toBeCloseTo(c, 9);
        }
      }
    }
  });

  it('turns every blue structure, camp and spawn into a red one', () => {
    const of = (team: string) => MAP.structures.filter((s) => s.team === team);
    for (const s of of('blue')) {
      const twin = of('red').find((o) => key(o) === key(turn(s)));
      expect(twin, s.id).toMatchObject({ kind: s.kind, tier: s.tier, r: s.r });
    }
    expect(of('red')).toHaveLength(of('blue').length);
    expect(keys(MAP.spawns.blue.map(turn))).toEqual(keys(MAP.spawns.red));
    expect(keys(MAP.camps.filter((c) => c.side === 'blue').map(turn))).toEqual(
      keys(MAP.camps.filter((c) => c.side === 'red'))
    );
  });

  it('gives both teams the same walk to each lane and to the river', () => {
    const middles = { top: { x: -80, z: -80 }, mid: { x: 0, z: 0 }, bot: { x: 80, z: 80 } };
    const [blue, red] = [MAP.spawns.blue[0]!, MAP.spawns.red[0]!];
    for (const lane of LANES) {
      const there = walked(blue, middles[lane]);
      expect(there).toBeGreaterThan(0);
      // Grid search may pick another of several nearly equal routes
      expect(Math.abs(walked(red, turn(middles[lane])) - there)).toBeLessThan(0.5);
      expect(Math.abs(walked(red, middles[lane]) - there)).toBeLessThan(0.5);
    }
  });
});

describe('layout', () => {
  it('has 11 towers, a core and five spawns per team, with unique ids', () => {
    for (const team of ['blue', 'red'] as const) {
      const mine = MAP.structures.filter((s) => s.team === team);
      expect(mine.filter((s) => s.kind === 'core')).toHaveLength(1);
      expect(mine.filter((s) => s.kind === 'tower')).toHaveLength(11);
      for (const lane of LANES) {
        const tiers = mine.filter((s) => s.lane === lane).map((s) => s.tier);
        expect(tiers.sort()).toEqual(['base', 'inner', 'outer']);
      }
      expect(MAP.spawns[team]).toHaveLength(5);
    }
    const ids = [...MAP.structures, ...MAP.camps].map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('puts each tower on the lane it is named after', () => {
    for (const s of MAP.structures) {
      if (!s.lane) continue;
      const lane = MAP.ground.find(
        (g) => g.kind === 'lane' && key(g.points[0]!) === key(MAP.lanes[s.lane!][0]!)
      )!;
      expect(groundClearance({ ...MAP, ground: [lane] }, s.x, s.z), s.id).toBeGreaterThan(s.r);
    }
  });

  it('lets a unit follow every lane past standing towers, both ways', () => {
    for (const lane of LANES) {
      for (const team of ['blue', 'red'] as const) {
        const path = lanePath(MAP, lane, team);
        for (let i = 1; i < path.length; i++) {
          expect(walk.canWalkStraight(path[i - 1]!, path[i]!, 1, solid)).toBe(true);
        }
      }
    }
    expect(lanePath(MAP, 'mid', 'blue')[0]!.x).toBeLessThan(0);
    expect(lanePath(MAP, 'mid', 'red')[0]!.x).toBeGreaterThan(0);
  });

  it('keeps the jungle behind walls between the lanes', () => {
    const jungle = MAP.camps.find((c) => c.id === 'blue-top-lane')!;
    expect(walk.canWalkStraight(MAP.spawns.blue[0]!, jungle, R)).toBe(false);
    expect(groundClearance(MAP, -74, -2)).toBeLessThan(0);
  });
});

describe('walking', () => {
  const spawn = MAP.spawns.blue[0]!;

  it('reaches every camp, spawn and structure from the blue base', () => {
    for (const to of [...MAP.camps, ...MAP.spawns.blue, ...MAP.spawns.red, ...MAP.structures]) {
      const path = walk.findPath(spawn, to, R, solid);
      let at: Point = spawn;
      if (key(to) !== key(spawn)) expect(path.length, key(to)).toBeGreaterThan(0);
      for (const next of path) {
        expect(walk.canWalkStraight(at, next, R, solid)).toBe(true);
        at = next;
      }
      const solidR = 'tier' in to ? (to as Structure).r + R + 1 : 0.001;
      expect(Math.sqrt((at.x - to.x) ** 2 + (at.z - to.z) ** 2)).toBeLessThan(solidR);
    }
  });

  it('goes to the nearest free place for a click in a wall or off the map', () => {
    for (const click of [{ x: -74, z: -2 }, { x: 150, z: -150 }]) {
      const end = walk.findPath(spawn, click, R, solid).at(-1)!;
      expect(walk.canStand(end, R, solid)).toBe(true);
    }
  });

  it('opens the ground under a destroyed tower', () => {
    const t = MAP.structures.find((s) => s.id === 'blue-mid-outer')!;
    expect(walk.canStand(t, R, standing(MAP))).toBe(false);
    expect(walk.canStand(t, R, standing(MAP, new Set([t.id])))).toBe(true);
  });

  it('slides a pushed unit along walls and towers, never into them', () => {
    const tower = MAP.structures.find((s) => s.id === 'blue-top-outer')!;
    const starts: Point[] = [{ x: -84, z: -45 }, { x: 0, z: 0 }, spawn, { x: tower.x, z: tower.z + 3 }];
    for (const start of starts) {
      for (const [dx, dz] of [[1, 0.3], [-1, 0.3], [0.3, 1], [0.2, -1], [-1, -1]] as const) {
        let at: Point = start;
        for (let i = 0; i < 200; i++) {
          at = walk.slide(at, { x: at.x + dx * 0.4, z: at.z + dz * 0.4 }, R, solid);
          // Free ground, or at a pit, which does not stop a push
          expect(walk.canStand(at, R, solid) || voidDepth(MAP, at.x, at.z) > -R).toBe(true);
        }
      }
    }
    // Pressed against the lane's wall at an angle, it still gets along the lane
    let at: Point = { x: -80, z: 0 };
    for (let i = 0; i < 20; i++) at = walk.slide(at, { x: at.x + 0.3, z: at.z + 0.3 }, R, solid);
    expect(at.z).toBeGreaterThan(5);
  });

  it('walks the exact distance asked for and stops at the end', () => {
    const path = [{ x: 3, z: 0 }, { x: 3, z: 4 }];
    const half = advance({ x: 0, z: 0 }, path, 5);
    expect(half).toEqual({ at: { x: 3, z: 2 }, path: [{ x: 3, z: 4 }] });
    expect(advance(half.at, half.path, 99)).toEqual({ at: { x: 3, z: 4 }, path: [] });
  });
});

describe('pits', () => {
  const pit = MAP.voids[0]!.points[0]!;
  const edge = { x: pit.x + 6, z: pit.z };

  it('are the same for both teams and on both sides of mid', () => {
    const shapes = (way: (a: Point) => Point) =>
      MAP.voids.map((v) => keys(v.points.map(way)).join(' ')).sort();
    const same = shapes((a) => a);
    for (const way of [turn, acrossRiver, acrossMid]) expect(shapes(way)).toEqual(same);
  });

  it('touch walkable ground, and no lane path, camp, spawn or structure', () => {
    for (const v of MAP.voids) {
      let touches = false;
      for (let x = -99.5; x < 100; x++) {
        for (let z = -99.5; z < 100; z++) {
          const d = voidDepth({ ...MAP, voids: [v] }, x, z);
          if (d > 0 && groundClearance(MAP, x, z) > 0) touches = true;
        }
      }
      expect(touches).toBe(true);
    }
    for (const s of [...MAP.structures, ...MAP.camps]) {
      expect(voidDepth(MAP, s.x, s.z)).toBeLessThan(-s.r);
    }
    for (const at of [...MAP.spawns.blue, ...MAP.spawns.red]) {
      expect(overVoid(MAP, at)).toBe(false);
    }
  });

  it('are walked around, and a click in one stops at the edge', () => {
    expect(walk.canWalkStraight(edge, pit, R)).toBe(false);
    const end = walk.findPath(edge, pit, R).at(-1)!;
    expect(walk.canStand(end, R)).toBe(true);
  });

  it('catch a unit that is pushed in', () => {
    expect(overVoid(MAP, edge)).toBe(false);
    expect(overVoid(MAP, walk.slide(edge, pit, R, solid))).toBe(true);
  });
});

describe('use on a server', () => {
  it('is plain data', () => {
    expect(JSON.parse(JSON.stringify(MAP))).toEqual(
      JSON.parse(JSON.stringify(structuredClone(MAP)))
    );
  });

  it('imports nothing from outside its own folder', () => {
    const here = dirname(fileURLToPath(import.meta.url));
    for (const file of readdirSync(here).filter((f) => !f.endsWith('.test.ts'))) {
      const src = readFileSync(join(here, file), 'utf8');
      for (const m of src.matchAll(/from '([^']+)'/g)) {
        expect(m[1], file).toMatch(/^\.\/[^/]+$/);
      }
    }
  });
});
