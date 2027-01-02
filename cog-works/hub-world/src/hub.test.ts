import { describe, expect, it } from 'vitest';
import { FEEL } from '../../game/src/data/feel';
import cardData from '../../public/data/cardData.json';
import { CARD, ROOM, ROOM_START, cardSlots } from './shop';
import {
  BUILDINGS,
  CARS,
  CREDIT,
  DOOR,
  DROPS,
  HALF,
  LIP,
  PADS,
  RAMPS,
  ROADS,
  TRAIL,
  TREES,
  isInside,
  landAt,
  nearestEdge,
} from './layout';
import { HubLink, type VisitorState, type Wire } from './link';
import { CAR, Car, LOST_Y, Runner, clearShare, floorAt, isInWhirlpool, pushOut } from './physics';

const DT = 1 / 60;
const STILL = { x: 0, z: 0 };
const runner = () =>
  new Runner({
    speed: FEEL.moveSpeed * FEEL.sprintMult,
    jumpSpeed: FEEL.jumpSpeed,
    secondJumpSpeed: FEEL.doubleJumpSpeed,
    gravity: FEEL.gravity,
  });

const highest = (x: number, z: number) => floorAt(x, z, 1e4, 0);

describe('the place', () => {
  it('has the real shops, streets and slope', () => {
    expect(BUILDINGS.filter((b) => b.kind === 'shop').length).toBeGreaterThan(8);
    expect(new Set(ROADS.map((r) => r.name))).toContain('Aliʻi Drive');
    expect(new Set(ROADS.map((r) => r.name))).toContain('Kamehameha III Road');
    // The land climbs from the sea side to the mountain side
    expect(landAt(HALF, 0) - landAt(-HALF, 0)).toBeGreaterThan(40);
    expect(CREDIT).toContain('OpenStreetMap');
  });

  it('keeps drops, pads and cars in the open, on the ground', () => {
    const isFree = (x: number, z: number, r: number) => {
      const at = { x, y: landAt(x, z), z };
      return pushOut(at, r, 0.3) === null && highest(x, z) === landAt(x, z);
    };
    for (const d of DROPS) expect(isFree(d.x, d.z, 1), `drop ${d.x}`).toBe(true);
    for (const p of PADS) expect(isFree(p.x, p.z, 0.45), `pad ${p.x}`).toBe(true);
    for (const c of CARS) expect(isFree(c.x, c.z, CAR.r), `car ${c.x}`).toBe(true);
  });

  it('puts no tree in a street or a building', () => {
    expect(TREES.length).toBeGreaterThan(40);
    for (const [x, z] of TREES) {
      expect(BUILDINGS.some((b) => isInside(b.points, x, z))).toBe(false);
    }
  });
});

describe('on foot', () => {
  it('lands from the drop and runs, uphill too', () => {
    const r = runner();
    r.place(DROPS[0]!, 32);
    let t = 0;
    for (; !r.grounded && t < 5; t += DT) r.update(DT, STILL, false);
    expect(r.at.y).toBeCloseTo(landAt(r.at.x, r.at.z), 6);
    expect(t).toBeLessThan(1.5);
    for (let i = 0; i < 60; i++) {
      r.update(DT, { x: 1, z: 0 }, false);
      expect(r.grounded).toBe(true);
    }
    expect(r.speed).toBeGreaterThan(9);
  });

  it('jumps twice, not three times', () => {
    const r = runner();
    r.place(DROPS[0]!, 0);
    r.update(DT, STILL, false);
    r.update(DT, STILL, true);
    const first = r.vy;
    for (let i = 0; i < 10; i++) r.update(DT, STILL, false);
    r.update(DT, STILL, true);
    expect(r.vy).toBeGreaterThan(first * 0.8);
    const before = r.vy;
    r.update(DT, STILL, true);
    expect(r.vy).toBeLessThan(before);
  });

  it('never enters a building, and reaches a roof from every pad', () => {
    expect(PADS.length).toBeGreaterThan(7);
    for (const pad of PADS) {
      const wall = BUILDINGS.filter((b) => b.kind === 'shop')
        .map((b) => ({ b, edge: nearestEdge(b.points, pad.x, pad.z) }))
        .sort((a, b) => a.edge.d - b.edge.d)[0]!;
      const way = { x: (wall.edge.x - pad.x) / wall.edge.d, z: (wall.edge.z - pad.z) / wall.edge.d };
      const r = runner();
      r.place({ x: pad.x, z: pad.z, yaw: 0 }, 0.1);
      let roof = false;
      for (let i = 0; i < 150 && !roof; i++) {
        const gone = Math.hypot(r.at.x - pad.x, r.at.z - pad.z);
        r.update(DT, gone < 5 ? way : STILL, false);
        expect(isInside(wall.b.points, r.at.x, r.at.z) && r.at.y < wall.b.top - 0.7).toBe(false);
        roof = r.grounded && r.at.y === wall.b.top;
      }
      expect(roof, `pad ${pad.x} ${pad.z}`).toBe(true);
    }
  });

  it('falls off the cliff into the sea', () => {
    const r = runner();
    r.place({ x: HALF - 1, z: 0, yaw: 0 }, 0);
    for (let i = 0; i < 300 && r.at.y > LOST_Y; i++) r.update(DT, { x: 1, z: 0 }, false);
    expect(r.at.y).toBeLessThanOrEqual(LOST_Y);
  });
});

describe('the End of the World', () => {
  const steps = TRAIL.points.flatMap((v, i, all) => (i % 2 ? [] : [{ x: v, z: all[i + 1]! }]));

  it('is reached on foot along the path, without a jump', () => {
    const r = runner();
    r.place({ ...steps[0]!, yaw: 0 }, 0);
    r.update(DT, STILL, false);
    let t = 0;
    for (const goal of steps.slice(1, -1)) {
      for (; Math.hypot(goal.x - r.at.x, goal.z - r.at.z) > 1 && t < 60; t += DT) {
        const d = Math.hypot(goal.x - r.at.x, goal.z - r.at.z);
        r.update(DT, { x: (goal.x - r.at.x) / d, z: (goal.z - r.at.z) / d }, false);
        expect(r.grounded, `at ${r.at.x} ${r.at.z}`).toBe(true);
      }
    }
    expect(Math.abs(r.at.y - LIP.y)).toBeLessThan(0.5);
    expect(t).toBeLessThan(30);
  });

  it('is reached by car, which flies into the whirlpool', () => {
    const c = new Car({ ...steps[0]!, yaw: -Math.PI / 2 });
    let t = 0;
    for (const goal of [...steps.slice(1, -2), { x: -400, z: -40 }]) {
      for (; Math.hypot(goal.x - c.at.x, goal.z - c.at.z) > 14 && c.at.y >= LOST_Y; t += DT) {
        const off = Math.atan2(goal.x - c.at.x, goal.z - c.at.z) - c.yaw;
        const turn = -4 * Math.atan2(Math.sin(off), Math.cos(off));
        c.update(DT, c.at.x < -245 && c.speed > 16 ? -1 : 1, Math.max(-1, Math.min(1, turn)));
      }
    }
    expect(isInWhirlpool(c.at.x, c.at.z), `lands at ${c.at.x} ${c.at.z}`).toBe(true);
    expect(t).toBeLessThan(13);
  });

  it('drops a runner into the whirlpool, at a walk or with a double jump', () => {
    for (const [speed, jumps] of [[0.2, 0], [1, 0], [1, 2]] as const) {
      const r = runner();
      r.put(LIP, LIP.y);
      for (let i = 0; i < 600 && r.at.y >= LOST_Y; i++) {
        const jump = r.at.x < LIP.x - 1 && i % 12 === 0 && jumps > 0;
        r.update(DT, { x: -speed, z: 0 }, jump);
      }
      expect(r.at.y).toBeLessThan(LOST_Y);
      expect(isInWhirlpool(r.at.x, r.at.z), `speed ${speed}, lands at ${r.at.x}`).toBe(true);
    }
  });

  it('cannot be climbed or walked into from the water side', () => {
    const at = { x: -302, y: 2, z: -40 };
    expect(pushOut(at, 0.45, 0.6)).not.toBeNull();
  });
});

describe('the card shop', () => {
  it('has a door in the open that a runner from the lot reaches', () => {
    const at = { x: DOOR.x, y: landAt(DOOR.x, DOOR.z), z: DOOR.z };
    expect(pushOut(at, 0.45, 0.6)).toBeNull();
    expect(PADS.every((p) => Math.hypot(p.x - DOOR.x, p.z - DOOR.z) > p.r + DOOR.r)).toBe(true);
    const r = runner();
    r.place({ x: DOOR.x + Math.sin(DOOR.yaw) * 20, z: DOOR.z + Math.cos(DOOR.yaw) * 20, yaw: 0 }, 0);
    let t = 0;
    for (; Math.hypot(DOOR.x - r.at.x, DOOR.z - r.at.z) > DOOR.r && t < 5; t += DT) {
      r.update(DT, { x: -Math.sin(DOOR.yaw), z: -Math.cos(DOOR.yaw) }, false);
    }
    expect(t).toBeLessThan(3);
  });

  it('keeps people in the room, however they jump', () => {
    for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const r = runner();
      r.put(ROOM_START, ROOM_START.y);
      for (let i = 0; i < 300; i++) r.update(DT, { x, z }, i % 15 === 0);
      expect(Math.abs(r.at.x - ROOM.x)).toBeLessThan(ROOM.width / 2);
      expect(Math.abs(r.at.z - ROOM.z)).toBeLessThan(ROOM.depth / 2);
      expect(r.at.y).toBeGreaterThanOrEqual(ROOM.y);
    }
  });

  it('has room for every card and some more, without overlap', () => {
    for (const count of [1, cardData.length, 105]) {
      const slots = cardSlots(count);
      expect(slots).toHaveLength(count);
      slots.forEach((a, i) => {
        expect(a.y - CARD.height / 2).toBeGreaterThan(ROOM.y);
        expect(a.y + CARD.height / 2).toBeLessThan(ROOM.y + ROOM.height);
        for (const b of slots.slice(i + 1)) {
          const apart = Math.hypot(a.x - b.x, a.z - b.z) >= CARD.width || Math.abs(a.y - b.y) >= CARD.height;
          expect(apart, `${count} cards`).toBe(true);
        }
      });
    }
  });
});

describe('by car', () => {
  it('drives and turns right for a positive turn', () => {
    const c = new Car({ x: -45, z: -40, yaw: Math.PI });
    for (let i = 0; i < 30; i++) c.update(DT, 1, 0);
    expect(c.at.z).toBeLessThan(-41);
    c.update(0.2, 1, 1);
    // Facing north (-z), right is east (+x)
    expect(Math.sin(c.yaw)).toBeGreaterThan(0);
  });

  it('is stopped by a wall', () => {
    const c = new Car({ x: -12, z: -60, yaw: Math.PI / 2 });
    for (let i = 0; i < 120; i++) {
      c.update(DT, 1, 0);
      expect(BUILDINGS.some((b) => isInside(b.points, c.at.x, c.at.z))).toBe(false);
    }
  });

  it('drives up the ramp onto the long roof, and flies off a jump', () => {
    const run = (i: number, back: number) => {
      const s = RAMPS[i]!.slope!;
      const c = new Car({ x: s.x0 - s.dx * back, z: s.z0 - s.dz * back, yaw: Math.atan2(s.dx, s.dz) });
      let high = -Infinity;
      let air = 0;
      for (let n = 0; n < 200; n++) {
        c.update(DT, 1, 0);
        if (!c.grounded) air += DT;
        if (n < 130) high = Math.max(high, c.at.y);
      }
      return { high, air };
    };
    expect(run(0, 12).high).toBeGreaterThan(RAMPS[0]!.top - 0.1);
    const jump = run(1, 24);
    expect(jump.high).toBeGreaterThan(RAMPS[1]!.top + 0.4);
    expect(jump.air).toBeGreaterThan(0.6);
  });
});

it('the camera stops short of a building', () => {
  const b = BUILDINGS.find((o) => o.kind === 'shop')!;
  const edge = nearestEdge(b.points, b.x, b.z);
  const way = { x: (edge.x - b.x) / edge.d, z: (edge.z - b.z) / edge.d };
  const from = { x: edge.x + way.x, y: b.level + 1.5, z: edge.z + way.z };
  expect(clearShare(from, { x: b.x, y: b.level + 1.5, z: b.z })).toBeLessThan(0.3);
  expect(clearShare(from, { ...from, y: b.top + 9 })).toBe(1);
});

describe('meeting others', () => {
  const pair = () => {
    const ears: Array<(m: unknown) => void> = [];
    const wire = (i: number): Wire => ({
      send: (m) => ears.forEach((on, j) => j !== i && on(structuredClone(m))),
      listen: (on) => (ears[i] = on),
      close: () => undefined,
    });
    return [new HubLink(wire(0), 'a'), new HubLink(wire(1), 'b'), wire(2)] as const;
  };
  const at = (from: VisitorState['from']): VisitorState => ({
    from, fighter: 'pepe', x: 1, y: 2, z: 3, yaw: 0, motion: 'run', car: -1,
  });

  it('shows an arena player and a MOBA player to each other until one leaves', () => {
    const [a, b] = pair();
    a.update(DT, at('arena'));
    b.update(DT, at('moba'));
    expect([...a.others.values()][0]).toMatchObject({ id: 'b', from: 'moba', x: 1 });
    expect([...b.others.values()][0]).toMatchObject({ id: 'a', from: 'arena' });
    a.update(DT, null);
    expect(b.others.size).toBe(0);
  });

  it('forgets a silent visitor and ignores bad messages', () => {
    const [a, b, raw] = pair();
    b.update(DT, at('moba'));
    a.update(3.5, null);
    expect(a.others.size).toBe(0);
    for (const bad of [null, 'x', { id: 'c' }, { id: 'c', ...at('moba'), x: NaN }, { id: 'c', ...at('moba'), from: 'chess' }]) {
      raw.send(bad);
    }
    expect(a.others.size).toBe(0);
  });
});
