/**
 * Client side of an online match: sends commands, predicts the player's own fighter,
 * and plays other units slightly in the past so that they move smoothly.
 * No graphics or DOM, so the load test drives the same code as the browser.
 */
import { StepClock, STEP_SECONDS, type TeamId } from '../../combat';
import {
  createFighter,
  stepFighter,
  writeMotion,
  type OnlineFighter,
} from '../fighterStep';
import {
  PROTOCOL_VERSION,
  type BallRow,
  type MatchEvent,
  type PlayerCommand,
  type ServerMessage,
  type SnapshotMessage,
  type UnitInfo,
  type WelcomeMessage,
} from '../protocol';

export type PlayerInput = Omit<PlayerCommand, 'seq'>;

/** The part of WebSocket used here; browsers and Node both have it. */
export interface Socket {
  readyState: number;
  send(text: string): void;
  close(): void;
  addEventListener(type: 'message', fn: (e: { data: unknown }) => void): void;
  addEventListener(type: 'open' | 'close' | 'error', fn: () => void): void;
}

export interface NetClientOptions {
  socket: Socket;
  input: () => PlayerInput;
  /** How far in the past other units are shown, in milliseconds. */
  interpolationMs?: number;
  /** Pretend network: one-way delay and the most that is randomly added to it. */
  lagMs?: number;
  jitterMs?: number;
  now?: () => number;
  onEvent?: (e: MatchEvent, at: number) => void;
}

export interface SeenUnit extends UnitInfo {
  x: number;
  z: number;
  facing: number;
  hp: number;
  mana: number;
  charge: number;
  rolling: boolean;
}

interface Frame {
  tick: number;
  units: Map<number, SeenUnit>;
  balls: Map<number, BallRow>;
}

export interface NetMeasures {
  /** Milliseconds from sending a command to seeing it in a server state. */
  ackMs: number[];
  /** Metres by which the server moved our predicted fighter, per snapshot. */
  correctionM: number[];
  /** Times other units were drawn, and how many of those had no newer state to move toward. */
  views: number;
  starved: number;
  bytesIn: number;
  snapshots: number;
}

const STEP_MS = STEP_SECONDS * 1000;
/** Three seconds of unanswered commands: the connection is stuck, so stop piling them up. */
const MAX_PENDING = 90;

export class NetClient {
  welcome: WelcomeMessage | null = null;
  status: 'connecting' | 'playing' | 'full' | 'closed' | 'wrong version' =
    'connecting';
  readonly measures: NetMeasures = {
    ackMs: [],
    correctionM: [],
    views: 0,
    starved: 0,
    bytesIn: 0,
    snapshots: 0,
  };
  private readonly opts: Required<Omit<NetClientOptions, 'onEvent'>> &
    Pick<NetClientOptions, 'onEvent'>;
  private readonly clock = new StepClock();
  private readonly me: OnlineFighter = createFighter();
  private readonly roster = new Map<number, UnitInfo>();
  private pending: { cmd: PlayerCommand; sentAt: number }[] = [];
  private frames: Frame[] = [];
  private seq = 0;
  private lastAdvance: number | null = null;
  /** Server time minus local time in ms, from the recent snapshots that arrived fastest. */
  private offsets: { at: number; value: number }[] = [];
  private readonly lagOut: () => number;
  private readonly lagIn: () => number;

  constructor(opts: NetClientOptions) {
    this.opts = {
      interpolationMs: 100,
      lagMs: 0,
      jitterMs: 0,
      now: () => performance.now(),
      ...opts,
    };
    this.lagOut = this.orderedLag();
    this.lagIn = this.orderedLag();
    const { socket } = this.opts;
    socket.addEventListener('message', (e) => {
      const text = String(e.data);
      this.later(this.lagIn, () => this.receive(text));
    });
    socket.addEventListener('close', () => {
      if (this.status !== 'full' && this.status !== 'wrong version') {
        this.status = 'closed';
      }
    });
  }

  get team(): TeamId | null {
    return this.welcome?.team ?? null;
  }

  /** Random delays that never let a later message overtake an earlier one, like TCP. */
  private orderedLag(): () => number {
    let last = 0;
    return () => {
      const now = this.opts.now();
      const wait = this.opts.lagMs + Math.random() * this.opts.jitterMs;
      last = Math.max(last, now + wait);
      return last - now;
    };
  }

  private later(lag: () => number, fn: () => void): void {
    if (this.opts.lagMs <= 0 && this.opts.jitterMs <= 0) fn();
    else setTimeout(fn, lag());
  }

  /** Call every frame: sends one command per fixed step that has passed. */
  advance(): void {
    const now = this.opts.now();
    const seconds = this.lastAdvance === null ? 0 : (now - this.lastAdvance) / 1000;
    this.lastAdvance = now;
    const steps = this.clock.advance(seconds);
    if (this.status !== 'playing') return;
    for (let i = 0; i < steps; i++) {
      const cmd: PlayerCommand = { seq: ++this.seq, ...this.opts.input() };
      if (this.pending.length < MAX_PENDING) this.pending.push({ cmd, sentAt: now });
      if (this.alive) stepFighter(this.me, cmd, this.welcome!.spell);
      const text = JSON.stringify({ t: 'cmd', ...cmd });
      this.later(this.lagOut, () => {
        if (this.opts.socket.readyState === 1) this.opts.socket.send(text);
      });
    }
  }

  private receive(text: string): void {
    this.measures.bytesIn += text.length;
    const m = JSON.parse(text) as ServerMessage;
    if (m.t === 'welcome') {
      if (m.v !== PROTOCOL_VERSION) {
        this.status = 'wrong version';
        this.opts.socket.close();
        return;
      }
      this.welcome = m;
      this.status = 'playing';
    } else if (m.t === 'full') this.status = 'full';
    else if (m.t === 'roster') {
      for (const u of m.units) this.roster.set(u.id, u);
    }
    else if (m.t === 'snap') this.onSnapshot(m);
  }

  private onSnapshot(m: SnapshotMessage): void {
    const now = this.opts.now();
    const first = this.measures.snapshots++ === 0;
    this.offsets.push({ at: now, value: m.tick * STEP_MS - now });
    this.offsets = this.offsets.filter((o) => now - o.at < 3000);

    const units = new Map<number, SeenUnit>();
    for (const [id, x, z, facing, hp, mana, charge, rolling] of m.units) {
      const info = this.roster.get(id);
      if (info) {
        units.set(id, { ...info, x, z, facing, hp, mana, charge, rolling: rolling === 1 });
      }
    }
    const wasAlive = this.alive;
    this.frames.push({
      tick: m.tick,
      units,
      balls: new Map(m.balls.map((b) => [b[0], b])),
    });
    if (this.frames.length > 60) this.frames.shift();

    // Own fighter: take the server's state, then redo the commands it has not seen yet.
    const acked = this.pending.find((p) => p.cmd.seq === m.ack);
    if (acked) this.measures.ackMs.push(now - acked.sentAt);
    this.pending = this.pending.filter((p) => p.cmd.seq > m.ack);
    const { x, z } = this.me.body.position;
    writeMotion(this.me, m.you);
    if (this.alive) {
      for (const p of this.pending) stepFighter(this.me, p.cmd, this.welcome!.spell);
    }
    const at = this.me.body.position;
    // Joining, dying and coming back are real moves, not prediction errors.
    if (!first && wasAlive && this.alive) {
      this.measures.correctionM.push(Math.hypot(at.x - x, at.z - z));
    }
    for (const e of m.events) this.opts.onEvent?.(e, now);
  }

  private get latest(): Frame | undefined {
    return this.frames.at(-1);
  }

  get alive(): boolean {
    const me = this.welcome && this.latest?.units.get(this.welcome.id);
    return !me || me.hp > 0;
  }

  /** What to draw now. Our own fighter is in the present, the rest slightly in the past. */
  view(): { units: SeenUnit[]; balls: BallRow[] } {
    const latest = this.latest;
    if (!latest || !this.welcome) return { units: [], balls: [] };
    const offset = Math.max(...this.offsets.map((o) => o.value));
    const tick =
      (this.opts.now() + offset - this.opts.interpolationMs) / STEP_MS;

    this.measures.views++;
    if (tick > latest.tick) this.measures.starved++;

    let to = this.frames.findIndex((f) => f.tick >= tick);
    if (to < 0) to = this.frames.length - 1;
    const b = this.frames[to]!;
    const a = this.frames[to - 1] ?? b;
    const k =
      b.tick === a.tick
        ? 1
        : Math.max(0, Math.min(1, (tick - a.tick) / (b.tick - a.tick)));

    const units: SeenUnit[] = [];
    for (const u of b.units.values()) {
      if (u.id === this.welcome.id) continue;
      const from = a.units.get(u.id);
      units.push(from ? blend(from, u, k) : u);
    }
    const mine = latest.units.get(this.welcome.id);
    if (mine) {
      const { body, charge } = this.me;
      units.push({
        ...mine,
        x: body.position.x,
        z: body.position.z,
        facing: body.facing,
        charge: charge < 0 ? -1 : charge / this.welcome.spell.chargeMaxSeconds,
        rolling: body.rolling,
      });
    }
    const balls = [...b.balls.values()].map((ball): BallRow => {
      const from = a.balls.get(ball[0]);
      return from
        ? [
            ball[0],
            mix(from[1], ball[1], k),
            mix(from[2], ball[2], k),
            mix(from[3], ball[3], k),
            ball[4],
          ]
        : ball;
    });
    return { units, balls };
  }

  close(): void {
    this.opts.socket.close();
  }
}

function mix(a: number, b: number, k: number): number {
  return a + (b - a) * k;
}

function blend(a: SeenUnit, b: SeenUnit, k: number): SeenUnit {
  // A champion that came back to life jumps to its start; don't slide it across the map.
  if (a.hp <= 0 && b.hp > 0) return b;
  const turn = Math.atan2(Math.sin(b.facing - a.facing), Math.cos(b.facing - a.facing));
  return {
    ...b,
    x: mix(a.x, b.x, k),
    z: mix(a.z, b.z, k),
    facing: a.facing + turn * k,
  };
}
