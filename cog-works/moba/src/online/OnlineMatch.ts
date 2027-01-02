/**
 * One online match, run only on the server. No sockets and no clock in here.
 *
 * Health, mana, teams, damage and death belong to the combat core. This file moves
 * champions from player commands and flies Fireballs, then tells the core what they hit.
 */
import classAbilities from '../../../public/game/data/classAbilities.json';
import { FEEL } from '../../../game/src/data/feel';
import { fireballDamage } from '../../../game/src/field/elementInteractions';
import { channelManaCost } from '../../../game/src/ability/spellTypes';
import {
  FIREBALL_FLOOR_GAP,
  FIREBALL_HIT_RADIUS,
  FIREBALL_LAUNCH_Y,
  fireballRadius,
  launchFireballAt,
  stepFireball,
  type FlightVec,
} from '../../../game/src/field/fireballFlight';
import {
  CHAMPION,
  CREATURES,
  createSimulation,
  STEP_SECONDS,
  TEAMS,
  TICK_RATE,
  toTicks,
  type SimEvent,
  type Simulation,
  type TeamId,
  type UnitId,
  type UnitStats,
} from '../combat';
import {
  createFighter,
  readMotion,
  stepFighter,
  type OnlineFighter,
} from './fighterStep';
import {
  MAX_PLAYERS,
  round,
  type BallRow,
  type FireballTiming,
  type MatchEvent,
  type MotionState,
  type PlayerCommand,
  type UnitInfo,
  type UnitRow,
} from './protocol';

const fire = classAbilities.classes.fire;
export const FIREBALL_TIMING: FireballTiming = {
  cooldown: fire.cooldown,
  chargeMaxSeconds: fire.spell.chargeMaxSeconds,
};

/** Chest height, the point a Fireball is measured against (as in the arena game). */
const CHEST_Y = 1;
/**
 * Late commands a player may still catch up on, in steps (a quarter second).
 * It is also the limit on how long a player can hold commands back to gain from it.
 */
export const MAX_CATCH_UP = 8;
/** Commands kept per player. More than this means the sender runs too fast. */
const MAX_QUEUE = 16;

/** Movement and Fireball only: champions have no basic attack in this test. */
const MAGE: UnitStats = { ...CHAMPION, attackDamage: 0 };

interface Player {
  id: UnitId;
  team: TeamId;
  seat: number;
  fighter: OnlineFighter;
  queue: PlayerCommand[];
  /** Newest command received, and newest one applied. */
  lastSeq: number;
  ack: number;
  /** Steps skipped for want of a command, which the player may still make up for. */
  behind: number;
  /** Steps in a row without a command. */
  silent: number;
  reviveAt: number | null;
}

interface Ball {
  id: number;
  by: UnitId;
  team: TeamId;
  pos: FlightVec;
  vel: FlightVec;
  age: number;
  damage: number;
  r: number;
}

export interface SharedSnapshot {
  tick: number;
  units: UnitRow[];
  balls: BallRow[];
  events: MatchEvent[];
}

export class OnlineMatch {
  readonly sim: Simulation;
  private readonly players = new Map<UnitId, Player>();
  private balls: Ball[] = [];
  private events: MatchEvent[] = [];
  private nextBall = 1;

  private readonly creaturesPerTeam: number;

  /** `creaturesPerTeam` keeps that many zombies fighting, to load-test lane waves. */
  constructor(seed: number, creaturesPerTeam = 0) {
    this.sim = createSimulation({ seed });
    this.creaturesPerTeam = creaturesPerTeam;
  }

  get size(): number {
    return this.players.size;
  }

  /** Seat a player on the smaller team, or return null when the match is full. */
  join(): { id: UnitId; team: TeamId } | null {
    if (this.players.size >= MAX_PLAYERS) return null;
    const taken = (t: TeamId) =>
      [...this.players.values()].filter((p) => p.team === t);
    const team: TeamId =
      taken('blue').length <= taken('red').length ? 'blue' : 'red';
    const used = new Set(taken(team).map((p) => p.seat));
    let seat = 0;
    while (used.has(seat)) seat++;
    const at = spawnPoint(team, seat);
    const id = this.sim.spawn({
      team,
      kind: 'champion',
      type: 'mage',
      stats: MAGE,
      ...at,
    });
    this.players.set(id, {
      id,
      team,
      seat,
      fighter: createFighter(at.x, at.z),
      queue: [],
      lastSeq: 0,
      ack: 0,
      behind: 0,
      silent: 0,
      reviveAt: null,
    });
    return { id, team };
  }

  leave(id: UnitId): void {
    if (this.players.delete(id)) this.sim.remove(id);
  }

  /** Queue a command. Old, repeated and excess commands are ignored. */
  command(id: UnitId, cmd: PlayerCommand): void {
    const p = this.players.get(id);
    if (!p || cmd.seq <= p.lastSeq || p.queue.length >= MAX_QUEUE) return;
    p.lastSeq = cmd.seq;
    p.queue.push(cmd);
  }

  step(): void {
    if (this.sim.state.tick % TICK_RATE === 0) this.addCreatures();
    for (const p of this.players.values()) this.stepPlayer(p);
    this.stepBalls();
    for (const e of this.sim.step()) this.onSimEvent(e);
    const tick = this.sim.state.tick;
    for (const p of this.players.values()) {
      if (p.reviveAt !== null && tick >= p.reviveAt) this.revive(p);
    }
  }

  private stepPlayer(p: Player): void {
    const first = p.queue.shift() ?? null;
    if (!first) {
      // Wait a moment for a late command before moving on without it, so that a short
      // network hiccup does not make the player's own prediction wrong.
      if (++p.silent > MAX_CATCH_UP) this.apply(p, null);
      else p.behind = Math.min(MAX_CATCH_UP, p.behind + 1);
      return;
    }
    p.silent = 0;
    this.apply(p, first);
    while (p.behind > 0 && p.queue.length > 0) {
      p.behind--;
      this.apply(p, p.queue.shift()!);
    }
  }

  private apply(p: Player, cmd: PlayerCommand | null): void {
    if (cmd) p.ack = cmd.seq;
    if (p.reviveAt !== null) return;
    const wasRolling = p.fighter.body.rolling;
    const frac = stepFighter(p.fighter, cmd, FIREBALL_TIMING);
    const { body } = p.fighter;
    this.sim.setPosition(p.id, body.position.x, body.position.z);
    if (body.rolling && !wasRolling) {
      this.sim.applyStatus(p.id, p.id, 'dodge', body.rollTimer);
    }
    if (frac !== null && cmd) this.throwBall(p, cmd, frac);
  }

  private throwBall(p: Player, cmd: PlayerCommand, frac: number): void {
    const cost = channelManaCost(fire.cost, frac, 'hold_charge');
    if (!this.sim.spendMana(p.id, cost)) {
      p.fighter.cooldown = 0;
      return;
    }
    const at = p.fighter.body.position;
    const pos = { x: at.x, y: at.y + FIREBALL_LAUNCH_Y, z: at.z };
    // Chest height, so that someone standing on the aimed point is hit squarely.
    const aim = { x: cmd.aimX, y: CHEST_Y, z: cmd.aimZ };
    const ball: Ball = {
      id: this.nextBall++,
      by: p.id,
      team: p.team,
      pos,
      vel: launchFireballAt(pos, aim, frac),
      age: 0,
      damage: fireballDamage(frac),
      r: fireballRadius(frac),
    };
    this.balls.push(ball);
    this.events.push({ e: 'cast', ball: ball.id, by: p.id, seq: cmd.seq });
  }

  private stepBalls(): void {
    this.balls = this.balls.filter((b) => {
      b.age += STEP_SECONDS;
      stepFireball(b.pos, b.vel, b.age, STEP_SECONDS);
      const target = this.nearestFoe(b);
      if (target !== null) this.sim.hit(b.by, target, b.damage, 'ability');
      if (target === null && b.pos.y > FIREBALL_FLOOR_GAP) return true;
      this.events.push({
        e: 'boom',
        ball: b.id,
        x: round(b.pos.x),
        z: round(b.pos.z),
        hit: target,
      });
      return false;
    });
  }

  private nearestFoe(b: Ball): UnitId | null {
    let best: UnitId | null = null;
    let bestD = FIREBALL_HIT_RADIUS * FIREBALL_HIT_RADIUS;
    for (const u of this.sim.state.units) {
      if (u.team === b.team || u.hp <= 0) continue;
      const dx = u.x - b.pos.x;
      const dy = CHEST_Y - b.pos.y;
      const dz = u.z - b.pos.z;
      const d = dx * dx + dy * dy + dz * dz;
      if (d < bestD) {
        bestD = d;
        best = u.id;
      }
    }
    return best;
  }

  private onSimEvent(e: SimEvent): void {
    if (e.type !== 'death') return;
    this.events.push({ e: 'down', id: e.unit, by: e.killer });
    const p = this.players.get(e.unit);
    if (p) p.reviveAt = this.sim.state.tick + toTicks(FEEL.respawnDuration);
  }

  private revive(p: Player): void {
    const at = spawnPoint(p.team, p.seat);
    p.reviveAt = null;
    p.fighter = createFighter(at.x, at.z);
    this.sim.revive(p.id, at.x, at.z);
  }

  private addCreatures(): void {
    if (this.creaturesPerTeam <= 0) return;
    for (const team of TEAMS) {
      const have = this.sim.state.units.filter(
        (u) => u.team === team && u.kind === 'creature'
      ).length;
      const x = team === 'blue' ? -25 : 25;
      for (let i = have; i < this.creaturesPerTeam; i++) {
        const z = ((i % 3) - 1) * 15 + Math.floor(i / 3) * 0.5;
        this.sim.spawn({
          team,
          kind: 'creature',
          type: 'zombie',
          stats: CREATURES.zombie,
          x,
          z,
          path: [{ x: -x, z }],
        });
      }
    }
  }

  /** Units that joined after unit `afterId`. Ids only count up. */
  roster(afterId = 0): UnitInfo[] {
    return this.sim.state.units.filter((u) => u.id > afterId).map((u) => ({
      id: u.id,
      team: u.team,
      kind: u.kind,
      type: u.type,
      maxHp: u.stats.maxHp,
    }));
  }

  /** What everyone sees. Hands over the events since the last call. */
  takeSnapshot(): SharedSnapshot {
    const events = this.events;
    this.events = [];
    return {
      tick: this.sim.state.tick,
      units: this.sim.state.units.map((u) => {
        const f = this.players.get(u.id)?.fighter;
        const facing = f ? f.body.facing : Math.atan2(u.faceX, u.faceZ);
        const charge =
          f && f.charge >= 0 ? f.charge / FIREBALL_TIMING.chargeMaxSeconds : -1;
        return [
          u.id,
          round(u.x),
          round(u.z),
          round(facing),
          round(u.hp, 1),
          round(u.mana, 1),
          round(charge),
          f?.body.rolling ? 1 : 0,
        ];
      }),
      balls: this.balls.map((b) => [
        b.id,
        round(b.pos.x),
        round(b.pos.y),
        round(b.pos.z),
        round(b.r),
      ]),
      events,
    };
  }

  /** What only this player needs, to correct their own prediction. */
  motionOf(id: UnitId): { ack: number; you: MotionState } | null {
    const p = this.players.get(id);
    return p ? { ack: p.ack, you: readMotion(p.fighter) } : null;
  }
}

/** Teams start 20 m apart, close enough to fight at once. */
export function spawnPoint(team: TeamId, seat: number): { x: number; z: number } {
  return { x: team === 'blue' ? -10 : 10, z: [0, -4, 4, -8, 8][seat] ?? 0 };
}
