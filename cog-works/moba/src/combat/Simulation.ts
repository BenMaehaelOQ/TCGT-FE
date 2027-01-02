import type {
  Command,
  DamageKind,
  MoveResolver,
  SimEvent,
  SimState,
  StatusId,
  SpawnSpec,
  UnitId,
  UnitState,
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
