import { decide, distance } from './brain';
import {
  absorb,
  gainHp,
  gainMana,
  isAlive,
  loseHp,
  payMana,
} from './pools';
import { nextRandom } from './rng';
import { addStatus, damageTakenMult, hasStatus, moveMult } from './status';
import { STEP_SECONDS, toTicks } from './time';
import type {
  Command,
  DamageKind,
  MoveResolver,
  Order,
  SimEvent,
  SimState,
  StatusId,
  SpawnSpec,
  UnitId,
  UnitState,
  Vec2,
} from './types';

export interface SimOptions {
  seed: number;
  /** Default: open ground. */
  resolveMove?: MoveResolver;
}

export interface HitResult {
  /** Health removed. */
  hp: number;
  absorbed: number;
  dodged: boolean;
  killed: boolean;
}

/** One match. Same seed, same calls in the same order: same result. */
export interface Simulation {
  readonly state: Readonly<SimState>;
  unit(id: UnitId): Readonly<UnitState> | undefined;
  spawn(spec: SpawnSpec): UnitId;
  /** Take a unit out of the match without a death. */
  remove(id: UnitId): void;
  /** Put a unit somewhere, for bodies moved from outside. Skips the move resolver. */
  setPosition(id: UnitId, x: number, z: number): void;
  /** Bring a dead champion back with full pools. False if it isn't a dead champion. */
  revive(id: UnitId, x: number, z: number): boolean;

  /** Hurt a foe. Refused (null) for allies, the source itself, and dead or unknown targets. */
  hit(source: UnitId, target: UnitId, amount: number, kind?: DamageKind): HitResult | null;
  heal(id: UnitId, amount: number): number;
  /** Pay exactly `amount`, or refuse and spend nothing. */
  spendMana(id: UnitId, amount: number): boolean;
  /** Absorbs damage before health. Without `seconds` it lasts until used up. */
  addShield(id: UnitId, amount: number, seconds?: number): void;
  /** `strength` is described at StatusId. */
  applyStatus(
    source: UnitId | null,
    target: UnitId,
    status: StatusId,
    seconds: number,
    strength?: number
  ): void;

  /** Advance one fixed step. Returns everything that happened since the last step. */
  step(commands?: readonly Command[]): SimEvent[];
  /** Independent copy, safe to keep or send as JSON. */
  snapshot(): SimState;
  /** Fingerprint of the state, to check that two machines agree. */
  hash(): number;
}

export function createSimulation(options: SimOptions): Simulation {
  return new Match(
    { tick: 0, rng: options.seed >>> 0, nextId: 1, units: [] },
    options.resolveMove
  );
}

/** Continue from a snapshot. Pass the same move resolver as before. */
export function restoreSimulation(
  state: SimState,
  resolveMove?: MoveResolver
): Simulation {
  return new Match(structuredClone(state), resolveMove);
}

class Match implements Simulation {
  readonly state: SimState;
  private readonly resolveMove: MoveResolver | undefined;
  private events: SimEvent[] = [];

  constructor(state: SimState, resolveMove: MoveResolver | undefined) {
    this.state = state;
    this.resolveMove = resolveMove;
  }

  unit(id: UnitId): UnitState | undefined {
    return this.state.units.find((u) => u.id === id);
  }

  private living(id: UnitId): UnitState | undefined {
    const u = this.unit(id);
    return u && isAlive(u) ? u : undefined;
  }

  spawn(spec: SpawnSpec): UnitId {
    const numbers = Object.values(spec.stats).filter((v) => typeof v === 'number');
    if (!finite(spec.x, spec.z, ...numbers) || spec.stats.maxHp <= 0) {
      throw new Error('spawn needs finite numbers and maxHp above 0');
    }
    const id = this.state.nextId++;
    this.state.units.push({
      id,
      team: spec.team,
      kind: spec.kind,
      type: spec.type,
      stats: { ...spec.stats },
      x: spec.x,
      z: spec.z,
      // Face the middle of the map.
      ...direction(spec, { x: 0, z: 0 }, { faceX: 0, faceZ: 1 }),
      hp: spec.stats.maxHp,
      mana: spec.stats.maxMana,
      shields: [],
      statuses: [],
      order: advanceOrder(spec.path ?? []) ?? { type: 'idle' },
      target: null,
      attackReadyAt: 0,
    });
    this.events.push({ type: 'spawn', tick: this.state.tick, unit: id });
    return id;
  }

  remove(id: UnitId): void {
    this.state.units = this.state.units.filter((u) => u.id !== id);
  }

  setPosition(id: UnitId, x: number, z: number): void {
    const u = this.living(id);
    if (!u || !finite(x, z)) return;
    Object.assign(u, direction(u, { x, z }, u), { x, z });
  }

  revive(id: UnitId, x: number, z: number): boolean {
    const u = this.unit(id);
    if (!u || u.kind !== 'champion' || isAlive(u) || !finite(x, z)) return false;
    Object.assign(u, { x, z, hp: u.stats.maxHp, mana: u.stats.maxMana });
    return true;
  }

  hit(
    source: UnitId,
    target: UnitId,
    amount: number,
    kind: DamageKind = 'ability'
  ): HitResult | null {
    const from = this.unit(source);
    const to = this.living(target);
    if (!from || !to || from.team === to.team) return null;
    return this.damage(to, amount, kind, source, false);
  }

  heal(id: UnitId, amount: number): number {
    const u = this.unit(id);
    return u ? gainHp(u, amount) : 0;
  }

  spendMana(id: UnitId, amount: number): boolean {
    const u = this.living(id);
    return u !== undefined && payMana(u, amount);
  }

  addShield(id: UnitId, amount: number, seconds?: number): void {
    const u = this.living(id);
    if (!u || !(amount > 0)) return;
    const until =
      seconds === undefined ? null : this.state.tick + toTicks(seconds);
    u.shields.push({ amount, until });
  }

  applyStatus(
    source: UnitId | null,
    target: UnitId,
    status: StatusId,
    seconds: number,
    strength = 1
  ): void {
    const u = this.living(target);
    if (!u || !(seconds > 0) || !finite(strength)) return;
    const until = this.state.tick + toTicks(seconds);
    addStatus(u, { id: status, source, strength, until });
  }

  /**
   * Everyone decides from the same picture, then all move, then all strike. Two units that
   * kill each other in one step both die, so neither team gains from being listed first.
   */
  step(commands: readonly Command[] = []): SimEvent[] {
    const s = this.state;
    s.tick += 1;
    for (const c of commands) this.command(c);

    const plans = s.units
      .filter(isAlive)
      .map((unit) => ({ unit, intent: decide(unit, s.units) }));

    const strikes: { unit: UnitState; target: UnitState }[] = [];
    for (const { unit, intent } of plans) {
      unit.order = intent.order;
      unit.target = intent.target;
      if (intent.strike !== null && s.tick >= unit.attackReadyAt) {
        strikes.push({ unit, target: this.unit(intent.strike)! });
      }
    }
    for (const { unit, intent } of plans) {
      if (intent.walk) this.walk(unit, intent.walk, intent.walk.stop);
    }
    for (const { unit, target } of strikes) this.strike(unit, target);

    for (const u of s.units) {
      for (const burn of u.statuses.filter((x) => x.id === 'burn')) {
        this.damage(u, burn.strength * STEP_SECONDS, 'burn', burn.source, false);
      }
    }
    for (const u of s.units) {
      if (!isAlive(u)) continue;
      gainHp(u, u.stats.hpRegen * STEP_SECONDS);
      gainMana(u, u.stats.manaRegen * STEP_SECONDS);
      u.statuses = u.statuses.filter((x) => x.until > s.tick);
      u.shields = u.shields.filter((x) => x.until === null || x.until > s.tick);
    }
    s.units = s.units.filter((u) => isAlive(u) || u.kind === 'champion');

    const events = this.events;
    this.events = [];
    return events;
  }

  snapshot(): SimState {
    return structuredClone(this.state);
  }

  hash(): number {
    const text = JSON.stringify(this.state);
    let h = 2166136261;
    for (let i = 0; i < text.length; i++) {
      h = Math.imul(h ^ text.charCodeAt(i), 16777619);
    }
    return h >>> 0;
  }

  private command(c: Command): void {
    const u = this.living(c.unit);
    if (!u) return;
    switch (c.type) {
      case 'stop':
        u.order = { type: 'idle' };
        return;
      case 'move':
        if (finite(c.x, c.z)) u.order = { type: 'move', x: c.x, z: c.z };
        return;
      case 'attack': {
        const foe = this.living(c.target);
        if (foe && foe.team !== u.team) {
          u.order = { type: 'attack', target: foe.id };
        }
        return;
      }
      case 'advance':
        u.order = advanceOrder(c.path) ?? u.order;
        return;
    }
  }

  private walk(u: UnitState, goal: Vec2, stop: number): void {
    Object.assign(u, direction(u, goal, u));
    const left = distance(u, goal);
    const reach = u.stats.moveSpeed * moveMult(u) * STEP_SECONDS;
    const length = Math.min(left - stop, reach);
    if (!(length > 0)) return;
    // Land exactly on the goal instead of a rounding error beside it.
    const share = length === left ? 1 : length / left;
    const x = share === 1 ? goal.x : u.x + (goal.x - u.x) * share;
    const z = share === 1 ? goal.z : u.z + (goal.z - u.z) * share;
    const end = this.resolveMove ? this.resolveMove(u, x, z) : { x, z };
    u.x = end.x;
    u.z = end.z;
  }

  private strike(u: UnitState, target: UnitState): void {
    Object.assign(u, direction(u, target, u));
    u.attackReadyAt = this.state.tick + toTicks(u.stats.attackCd);
    let crit = false;
    if (u.stats.critChance > 0) {
      const roll = nextRandom(this.state.rng);
      this.state.rng = roll.rng;
      crit = roll.value < u.stats.critChance;
    }
    const amount = u.stats.attackDamage * (crit ? u.stats.critMult : 1);
    this.damage(target, amount, 'attack', u.id, crit);
  }

  /** The only place where health is lost. Adapted from the arena's DamageService. */
  private damage(
    u: UnitState,
    amount: number,
    kind: DamageKind,
    source: UnitId | null,
    crit: boolean
  ): HitResult {
    const result = { hp: 0, absorbed: 0, dodged: false, killed: false };
    if (!isAlive(u) || (kind !== 'execute' && !(amount > 0))) return result;

    if (kind === 'execute') {
      result.hp = loseHp(u, u.hp);
    } else {
      const direct = kind === 'attack' || kind === 'ability';
      if (direct && hasStatus(u, 'dodge')) {
        result.dodged = true;
      } else {
        const full = direct ? amount * damageTakenMult(u) : amount;
        result.absorbed = absorb(u, full);
        result.hp = loseHp(u, full - result.absorbed);
      }
    }
    result.killed = !isAlive(u);
    this.events.push({
      type: 'damage',
      tick: this.state.tick,
      kind,
      source,
      target: u.id,
      hp: result.hp,
      absorbed: result.absorbed,
      crit,
      dodged: result.dodged,
    });
    if (result.killed) {
      u.shields = [];
      u.statuses = [];
      u.order = { type: 'idle' };
      u.target = null;
      this.events.push({
        type: 'death',
        tick: this.state.tick,
        unit: u.id,
        killer: source,
      });
    }
    return result;
  }
}

function finite(...values: number[]): boolean {
  return values.every(Number.isFinite);
}

function advanceOrder(path: readonly Vec2[]): Order | null {
  if (path.length === 0 || !path.every((p) => finite(p.x, p.z))) return null;
  return {
    type: 'advance',
    path: path.map(({ x, z }) => ({ x, z })),
    next: 0,
  };
}

function direction(
  from: Vec2,
  to: Vec2,
  fallback: { faceX: number; faceZ: number }
): { faceX: number; faceZ: number } {
  const d = distance(from, to);
  if (!(d > 1e-6)) return { faceX: fallback.faceX, faceZ: fallback.faceZ };
  return { faceX: (to.x - from.x) / d, faceZ: (to.z - from.z) / d };
}
