import { describe, expect, it } from 'vitest';
import { launchFireballAt, stepFireball } from '../../../game/src/field/fireballFlight';
import { CHAMPION, STEP_SECONDS } from '../combat';
import { NetClient, type PlayerInput, type Socket } from './client/NetClient';
import { FIREBALL_TIMING, MAX_CATCH_UP, OnlineMatch } from './OnlineMatch';
import {
  ARENA_HALF,
  MAX_PLAYERS,
  parseClientMessage,
  type PlayerCommand,
} from './protocol';
import { Room } from './server/Room';

const still = { wishX: 0, wishZ: 0, dodge: false, charge: false, aimX: 0, aimZ: 0 };
const cmd = (seq: number, c: Partial<PlayerCommand> = {}): PlayerCommand => ({
  ...still,
  seq,
  ...c,
});

/** Blue charges for `steps` and throws at red's starting point. */
function throwAtRed(m: OnlineMatch, blue: number, aim: { x: number; z: number }, steps = 70) {
  for (let i = 1; i <= steps + 60; i++) {
    m.command(blue, cmd(i, { charge: i <= steps, aimX: aim.x, aimZ: aim.z }));
    m.step();
  }
}

describe('OnlineMatch', () => {
  it('fills both teams evenly and refuses an eleventh player', () => {
    const m = new OnlineMatch(1);
    const seats = Array.from({ length: MAX_PLAYERS }, () => m.join());
    expect(seats.filter((s) => s?.team === 'blue')).toHaveLength(5);
    expect(m.join()).toBeNull();
    m.leave(seats[0]!.id);
    expect(m.join()?.team).toBe('blue');
  });

  it('a full Fireball hurts an enemy for 20 and costs the thrower mana', () => {
    const m = new OnlineMatch(1);
    const blue = m.join()!;
    const red = m.join()!;
    const target = m.sim.unit(red.id)!;
    throwAtRed(m, blue.id, target);
    expect(target.hp).toBe(CHAMPION.maxHp - 20);
    expect(m.sim.unit(blue.id)!.mana).toBeLessThan(CHAMPION.maxMana);
  });

  it('a Fireball passes through allies', () => {
    const m = new OnlineMatch(1);
    const blue = m.join()!;
    m.join();
    const ally = m.join()!;
    const a = m.sim.unit(ally.id)!;
    expect(a.team).toBe('blue');
    throwAtRed(m, blue.id, a);
    expect(a.hp).toBe(CHAMPION.maxHp);
  });

  it('a fallen champion comes back at the start with full health', () => {
    const m = new OnlineMatch(1);
    const blue = m.join()!;
    const red = m.join()!;
    m.sim.hit(blue.id, red.id, 1000, 'ability');
    m.step();
    expect(m.sim.unit(red.id)!.hp).toBe(0);
    for (let i = 0; i < 100; i++) m.step();
    expect(m.sim.unit(red.id)!.hp).toBe(CHAMPION.maxHp);
  });

  it('sending commands faster than time passes gives no extra speed', () => {
    const run = (perStep: number) => {
      const m = new OnlineMatch(1);
      const { id } = m.join()!;
      let seq = 0;
      for (let i = 0; i < 30; i++) {
        for (let n = 0; n < perStep; n++) m.command(id, cmd(++seq, { wishX: 1 }));
        m.step();
      }
      return m.sim.unit(id)!.x;
    };
    expect(run(5)).toBe(run(1));
  });

  it('holding commands back gains at most the catch-up limit', () => {
    const m = new OnlineMatch(1);
    const { id } = m.join()!;
    for (let i = 0; i < 300; i++) m.step();
    for (let i = 1; i <= 16; i++) m.command(id, cmd(i, { wishX: 1 }));
    m.step();
    expect(m.motionOf(id)!.ack).toBe(1 + MAX_CATCH_UP);
  });

  it('ignores repeated and older commands', () => {
    const m = new OnlineMatch(1);
    const { id } = m.join()!;
    m.command(id, cmd(5));
    m.command(id, cmd(5));
    m.command(id, cmd(3));
    m.step();
    m.step();
    expect(m.motionOf(id)!.ack).toBe(5);
  });
});

describe('parseClientMessage', () => {
  it('rejects anything malformed', () => {
    const bad = ['', 'x', 'null', '[]', '{"t":"cmd"}', '{"t":"cmd","seq":1.5}', 'x'.repeat(600)];
    for (const text of bad) expect(parseClientMessage(text)).toBeNull();
    const noAim = { t: 'cmd', seq: 1, wishX: null, wishZ: 0, aimX: 0, aimZ: 0 };
    expect(parseClientMessage(JSON.stringify(noAim))).toBeNull();
  });

  it('limits aim and movement', () => {
    const m = parseClientMessage(
      JSON.stringify({ t: 'cmd', ...cmd(1, { wishX: 99, aimX: 1e9 }) })
    );
    expect(m).toMatchObject({ wishX: 1, aimX: ARENA_HALF });
  });
});

describe('fireballFlight', () => {
  it.each([3, 10, 25])('lands on a point %i m away', (d) => {
    const pos = { x: 0, y: 1.25, z: 0 };
    const vel = launchFireballAt(pos, { x: d * 0.8, y: 0, z: d * 0.6 }, 0.5);
    for (let age = STEP_SECONDS; pos.y > 0.2; age += STEP_SECONDS) {
      stepFireball(pos, vel, age, STEP_SECONDS);
    }
    expect(Math.hypot(pos.x - d * 0.8, pos.z - d * 0.6)).toBeLessThan(0.8);
  });
});

/** Two real clients and one room, joined by in-memory sockets on a hand-driven clock. */
describe('client and server together', () => {
  function play(steps: number, input: (player: number, step: number) => PlayerInput) {
    const room = new Room('t', 1, 1);
    let now = 0;
    let step = 0;
    const clients = [0, 1].map((n) => {
      let deliver: (e: { data: unknown }) => void = () => {};
      let id: number | null = null;
      const socket: Socket = {
        readyState: 1,
        send: (text) => room.receive(id!, text),
        close: () => {},
        addEventListener(type: string, fn: (e: { data: unknown }) => void) {
          if (type === 'message') deliver = fn;
        },
      };
      const c = new NetClient({ socket, now: () => now, input: () => input(n, step) });
      id = room.join({ send: (data) => deliver({ data }), pending: () => 0 });
      c.advance();
      return c;
    });
    for (step = 1; step <= steps; step++) {
      now += STEP_SECONDS * 1000;
      for (const c of clients) c.advance();
      room.step();
    }
    return { room, clients, later: (ms: number) => (now += ms) };
  }

  it('both browsers see the same two fighters', () => {
    const { clients, later } = play(60, (n) => ({ ...still, wishZ: n === 0 ? 1 : -1 }));
    later(100);
    const [a, b] = clients.map((c) =>
      c.view().units.sort((p, q) => p.id - q.id).map((u) => [u.id, u.team, u.x, u.z])
    );
    expect(a).toHaveLength(2);
    for (const i of [0, 1]) {
      expect(a![i]!.slice(0, 2)).toEqual(b![i]!.slice(0, 2));
      expect(a![i]![2]).toBeCloseTo(b![i]![2] as number, 1);
      expect(a![i]![3]).toBeCloseTo(b![i]![3] as number, 1);
    }
    expect(a![0]![3]).toBeGreaterThan(5);
  });

  it('predicts its own fighter exactly through turns, dodges and charging', () => {
    const { clients } = play(300, (_n, i) => ({
      ...still,
      wishX: Math.sin(i / 9),
      wishZ: Math.cos(i / 13),
      dodge: i % 50 === 0,
      charge: i % 80 > 40,
    }));
    const worst = Math.max(...clients[0]!.measures.correctionM);
    expect(worst).toBeLessThan(0.001);
  });

  it('gets the Fireball timing from the server', () => {
    const { clients } = play(1, () => still);
    expect(clients[0]!.welcome?.spell).toEqual(FIREBALL_TIMING);
  });
});
