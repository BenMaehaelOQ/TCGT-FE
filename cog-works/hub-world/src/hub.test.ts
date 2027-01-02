import { describe, expect, it } from 'vitest';
import { FEEL } from '../../game/src/data/feel';
import { CITY, SOLIDS } from './layout';
import { HubLink, type VisitorState, type Wire } from './link';
import { CAR, Car, LOST_Y, Runner, clearShare, floorAt, pushOut } from './physics';

const DT = 1 / 60;
const STILL = { x: 0, z: 0 };
const runner = () =>
  new Runner({
    speed: FEEL.moveSpeed * FEEL.sprintMult,
    jumpSpeed: FEEL.jumpSpeed,
    secondJumpSpeed: FEEL.doubleJumpSpeed,
    gravity: FEEL.gravity,
  });
const isFree = (x: number, z: number, r: number) => pushOut({ x, y: 0, z }, r, 0.1) === null;

describe('the city', () => {
  it('has no solids inside each other or on a street', () => {
    for (const [i, a] of SOLIDS.entries()) {
      for (const b of SOLIDS.slice(i + 1)) {
        const apart =
          Math.abs(a.x - b.x) >= a.hx + b.hx - 1e-9 || Math.abs(a.z - b.z) >= a.hz + b.hz - 1e-9;
        expect(apart, `${i}`).toBe(true);
      }
      for (const s of CITY.streets) {
        expect(Math.abs(a.x - s)).toBeGreaterThanOrEqual(a.hx + CITY.streetWidth / 2);
        expect(Math.abs(a.z - s)).toBeGreaterThanOrEqual(a.hz + CITY.streetWidth / 2);
      }
    }
  });

  it('keeps drops, pads and cars in the open', () => {
    for (const d of CITY.drops) expect(isFree(d.x, d.z, 1)).toBe(true);
    for (const p of CITY.pads) expect(isFree(p.x, p.z, 0.45)).toBe(true);
    for (const c of CITY.cars) expect(isFree(c.x, c.z, CAR.r)).toBe(true);
  });
});

describe('on foot', () => {
  it('lands from the drop and runs', () => {
    const r = runner();
    r.place(CITY.drops[0]!, 32);
    let t = 0;
    for (; !r.grounded && t < 5; t += DT) r.update(DT, STILL, false);
    expect(r.at.y).toBe(0);
    expect(t).toBeLessThan(1.5);
    r.update(DT, STILL, false);
    for (let i = 0; i < 60; i++) r.update(DT, { x: 0, z: 1 }, false);
    expect(r.speed).toBeCloseTo(FEEL.moveSpeed * FEEL.sprintMult, 1);
  });

  it('jumps twice, not three times', () => {
    const r = runner();
    r.place({ x: 24, z: 24, yaw: 0 }, 0);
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

  it('does not enter a building, and reaches a roof from its pad', () => {
    let reached = 0;
    const roofPads = CITY.pads.filter((p) => p.power === 36);
    for (const pad of roofPads) {
      const r = runner();
      r.place({ x: pad.x, z: pad.z, yaw: 0 }, 0.1);
      for (let i = 0; i < 150; i++) {
        // Press on to the wall, and let go once over the roof
        r.update(DT, pad.z - r.at.z < 5 ? { x: 0, z: -1 } : STILL, false);
        expect(floorAt(r.at.x, r.at.z, r.at.y, 0.61)).toBeLessThanOrEqual(r.at.y + 1e-6);
        if (r.grounded && r.at.y > 5) {
          reached++;
          break;
        }
      }
    }
    expect(roofPads.length).toBeGreaterThan(5);
    expect(reached).toBe(roofPads.length);
  });

  it('falls off the edge of the island', () => {
    const r = runner();
    r.place({ x: CITY.half - 1, z: 24, yaw: 0 }, 0);
    for (let i = 0; i < 180 && r.at.y > LOST_Y; i++) r.update(DT, { x: 1, z: 0 }, false);
    expect(r.at.y).toBeLessThanOrEqual(LOST_Y);
  });
});

describe('by car', () => {
  it('drives, turns right for a positive turn, and stops at a wall', () => {
    const c = new Car({ x: 24, z: 24, yaw: Math.PI });
    for (let i = 0; i < 30; i++) c.update(DT, 1, 0);
    expect(c.at.z).toBeLessThan(23);
    c.update(0.2, 1, 1);
    // Facing north (-z), right is east (+x)
    expect(Math.sin(c.yaw)).toBeGreaterThan(0);

    const hall = CITY.buildings.find((b) => b.top === 5)!;
    const d = new Car({ x: hall.x, z: hall.z + hall.hz + 12, yaw: Math.PI });
    for (let i = 0; i < 120; i++) {
      d.update(DT, 1, 0);
      expect(d.at.z).toBeGreaterThan(hall.z + hall.hz + CAR.r - 0.01);
    }
  });

  it('flies off a ramp and lands', () => {
    const ramp = CITY.ramps.find((r) => r.rise === '+x' && r.top < 4)!;
    const c = new Car({ x: ramp.x - 40, z: ramp.z, yaw: Math.PI / 2 });
    let air = 0;
    let high = 0;
    for (let i = 0; i < 240; i++) {
      c.update(DT, 1, 0);
      if (!c.grounded) air += DT;
      high = Math.max(high, c.at.y);
    }
    expect(high).toBeGreaterThan(ramp.top + 0.5);
    expect(air).toBeGreaterThan(0.6);
    expect(c.grounded).toBe(true);
  });
});

it('the camera stops short of a building', () => {
  const b = CITY.buildings[0]!;
  const from = { x: b.x + b.hx + 1, y: 1.5, z: b.z };
  expect(clearShare(from, { ...from, x: b.x })).toBeLessThan(0.3);
  expect(clearShare(from, { ...from, y: 9 })).toBe(1);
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
