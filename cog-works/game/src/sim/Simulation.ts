import type {
  Command,
  MoveResolver,
  SimEvent,
  SimState,
  SpawnSpec,
  UnitId,
  UnitState,
} from './types';

export interface SimOptions {
  seed: number;
  /** Default: open ground. */
  resolveMove?: MoveResolver;
}

/** One match. Same seed, same calls in the same order: same result. */
export interface Simulation {
  readonly state: Readonly<SimState>;
  unit(id: UnitId): Readonly<UnitState> | undefined;
  spawn(spec: SpawnSpec): UnitId;
  /** Advance one fixed step. Returns everything that happened since the last step. */
  step(commands?: readonly Command[]): SimEvent[];
  /** Independent copy, safe to keep or send as JSON. */
  snapshot(): SimState;
  /** Fingerprint of the state, to check that two machines agree. */
  hash(): number;
}
