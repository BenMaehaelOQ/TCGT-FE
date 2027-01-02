import { describe, expect, it } from 'vitest';
import { Ride, type Controls, type RideEvent } from './Ride';
import { Score, nameAir } from './score';
import { PEEL, barrelIn, cover, facePoint, lipPoint, sectionAt, sliceAt } from './wave';

const NONE: Controls = { x: 0, y: 0, jump: false, trick: false };

/** Play with a function that decides what to hold, and collect what happens. */
function play(ride: Ride, seconds: number, hold: (r: Ride) => Partial<Controls>) {
  const events: RideEvent[] = [];
  for (let t = 0; t < seconds; t += 1 / 60) {
    ride.update(1 / 60, { ...NONE, ...hold(ride) });
    events.push(...ride.takeEvents());
  }
  return events;
}

const names = (e: RideEvent[]) => e.flatMap((x) => (x.type === 'trick' ? [x.name] : []));
const falls = (e: RideEvent[]) => e.flatMap((x) => (x.type === 'wipeout' ? [x.why] : []));

/** Down for speed, then up at the lip with Space held. */
function jumper(air: (r: Ride) => Partial<Controls>) {
  let up = false;
  return (r: Ride): Partial<Controls> => {
    if (r.mode === 'air') {
      up = false;
      return air(r);
    }
    if (r.u < 0.2) up = true;
    return { y: up ? 1 : -1, x: r.d < 12 ? 1 : 0, jump: up };
  };
}

function firstJump(air: (r: Ride) => Partial<Controls>) {
  const ride = new Ride();
  const all: RideEvent[] = [];
  const pilot = jumper(air);
  while (ride.curl < 400) {
    all.push(...play(ride, 1 / 60, pilot));
    if (all.some((e) => e.type === 'land' || e.type === 'wipeout')) break;
  }
  return all;
}

describe('wave', () => {
  it('joins face and lip, and the lip reaches the flat water in a barrel', () => {
    const s = sectionAt(65);
    const w = sliceAt(2, s);
    expect(facePoint(w, 1).y).toBeCloseTo(w.height);
    expect(facePoint(w, 1).z).toBeCloseTo(lipPoint(w, 0).z);
    expect(facePoint(w, 0).y).toBe(0);
    expect(cover(w)).toBe(1);
    expect(lipPoint(w, w.thrown).y).toBeCloseTo(0);
    expect(cover(sliceAt(30, s))).toBe(0);
  });

  it('brings a barrel within the shortest wait of 10 s', () => {
    expect(barrelIn(0)).toBeLessThan(5);
    for (let x = 0; x < 300; x += 7) expect(barrelIn(x)).toBeLessThan(10);
  });
});

describe('riding', () => {
  it('keeps going for a minute with no hands on the controls', () => {
    const ride = new Ride();
    expect(falls(play(ride, 60, () => ({})))).toEqual([]);
    expect(ride.curl).toBeCloseTo(60 * PEEL, 0);
  });

  it('gets the same result at 30 and 144 frames a second', () => {
    const run = (fps: number) => {
      const r = new Ride();
      const pilot = jumper(() => ({}));
      // Decide at fixed moments so only the frame length differs
      for (let i = 0; i < 6; i++) {
        const c = { ...NONE, ...pilot(r) };
        for (let f = 0; f < fps / 2; f++) r.update(1 / fps, c);
      }
      return r.d;
    };
    expect(run(30)).toBeCloseTo(run(144), 0);
  });

  it('is caught by the white water after stalling too long', () => {
    expect(falls(play(new Ride(), 12, () => ({ x: -1 })))).toContain('Caught by the white water');
  });

  it('comes back onto the wave after a fall', () => {
    const ride = new Ride();
    while (ride.mode !== 'wipeout') play(ride, 1 / 60, () => ({ x: -1 }));
    play(ride, 2, () => ({}));
    expect(ride.mode).toBe('ride');
  });

  it('can stay in a barrel by stalling into it, and get out again', () => {
    const ride = new Ride();
    let longest = 0;
    const events = play(ride, 11, (r) => {
      longest = Math.max(longest, r.barrel);
      const deep = r.section.hollow > 8 ? 4 : 14;
      return { x: r.d > deep + 1 ? -1 : r.d < deep ? 1 : 0 };
    });
    expect(longest).toBeGreaterThan(2);
    expect(names(events)).toContain('Barrel');
    expect(falls(events)).toEqual([]);
    expect(ride.inBarrel).toBe(false);
  });

  it('turns off the lip without a jump', () => {
    let up = false;
    const e = play(new Ride(), 4, (r) => {
      if (r.u < 0.2) up = true;
      if (r.u > 0.95) up = false;
      return { y: up ? 1 : -1, x: 1 };
    });
    expect(names(e)).toContain('Snap');
  });
});

describe('jumps', () => {
  it('leaves time for at least two turns', () => {
    const turned = firstJump((r) => (r.airTime > 0.05 && r.airTime < 0.9 ? { x: 1 } : {}));
    expect(names(turned)).toContain('Air 720');
  });

  it('does not start a trick from keys held since before the jump', () => {
    expect(names(firstJump(() => ({ y: 1, jump: true })))).toEqual(['Air']);
  });

  it('falls when it lands in the middle of a turn', () => {
    const e = firstJump((r) => (r.flight > 0.88 ? { x: 1 } : {}));
    expect(falls(e)).toEqual(['Landed mid-turn']);
  });

  it('makes an ARS from a roll and a spin together', () => {
    const e = firstJump((r) => (r.airTime > 0.1 && r.airTime < 0.3 ? { x: 1, jump: true } : {}));
    expect(names(e)).toContain('ARS');
  });
});

describe('score', () => {
  it('multiplies a combo by its tricks and banks it after a pause', () => {
    const s = new Score();
    s.add({ name: 'Snap', points: 100 });
    s.add({ name: 'Air', points: 100 });
    expect(s.combo).toBe(400);
    expect(s.update(2.9, false)).toBe(0);
    expect(s.update(0.2, false)).toBe(400);
    expect(s.total).toBe(400);
  });

  it('halves repeats, and a fall costs only the open combo', () => {
    const s = new Score();
    s.add({ name: 'Snap', points: 200 });
    s.bank();
    s.add({ name: 'Snap', points: 200 });
    expect(s.add({ name: 'Snap', points: 200 })).toBe(100);
    expect(s.lose()).toBe(600);
    expect(s.total).toBe(200);
  });

  it('names turns', () => {
    expect(nameAir({ spin: 0, roll: 2, flip: 0, invert: 0 }).name).toBe('Double El Rollo');
    expect(nameAir({ spin: 2, roll: 1, flip: 0, invert: 0 }).name).toBe('ARS + 360');
    expect(nameAir({ spin: 0, roll: 0, flip: 1, invert: 0.5 }).name).toBe('Flip + Invert');
  });
});
