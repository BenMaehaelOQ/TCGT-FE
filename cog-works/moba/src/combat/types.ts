/**
 * Contract of the two-team combat core.
 *
 * SimState is plain JSON: send it, store it, restore it. Nothing here knows about
 * graphics, the DOM or the 1v1 arena. Positions are metres on the ground plane (x, z).
 */

export type TeamId = 'blue' | 'red';
export const TEAMS: readonly TeamId[] = ['blue', 'red'];

/** Unique within a match, counts up from 1, never reused. */
export type UnitId = number;

/** Champions stay in the state when dead; creatures and structures are removed. */
export type UnitKind = 'champion' | 'creature' | 'structure';

export interface Vec2 {
  x: number;
  z: number;
}

/** What a unit is trying to do. It keeps its order until told otherwise or finished. */
export type Order =
  /** Stand still, but attack foes within attack range. */
  | { type: 'idle' }
  /** Walk to a point and ignore foes. */
  | { type: 'move'; x: number; z: number }
  /** Chase and attack one unit. */
  | { type: 'attack'; target: UnitId }
  /** Walk along `path`, fighting foes that come within engageRadius. `next` indexes `path`. */
  | { type: 'advance'; path: Vec2[]; next: number };

/** Player input. Invalid commands (unknown or dead unit, bad target, NaN) are ignored. */
export type Command =
  | { type: 'stop'; unit: UnitId }
  | { type: 'move'; unit: UnitId; x: number; z: number }
  | { type: 'attack'; unit: UnitId; target: UnitId }
  | { type: 'advance'; unit: UnitId; path: Vec2[] };

export type StatusId =
  /** Move speed multiplier above 1. The strongest counts. */
  | 'haste'
  /** Move speed multiplier below 1. The strongest counts. */
  | 'slow'
  /** Damage per second. Burns from different sources add up. */
  | 'burn'
  /** Damage-taken multiplier above 1. The strongest counts. */
  | 'curse'
  /** Can't move or attack. Strength unused. */
  | 'stun'
  /** Attacks and abilities miss (a dodge). Strength unused. */
  | 'dodge';

export interface Status {
  id: StatusId;
  source: UnitId | null;
  strength: number;
  /** Last tick on which it has effect. */
  until: number;
}

export interface Shield {
  amount: number;
  /** Last tick on which it absorbs; null lasts until used up. */
  until: number | null;
}

/** Numbers that define a unit type. Times are in seconds, speeds in metres per second. */
export interface UnitStats {
  maxHp: number;
  hpRegen: number;
  maxMana: number;
  manaRegen: number;
  /** 0 never moves. */
  moveSpeed: number;
  /** HP removed per hit, before curse and shields. No hidden multiplier. 0 never attacks. */
  attackDamage: number;
  /** Measured to the target's edge, see `radius`. */
  attackRange: number;
  /** Seconds between attacks. */
  attackCd: number;
  /** An advancing unit fights foes this close. */
  engageRadius: number;
  /** Body size: attackers reach this unit from that much further away. */
  radius: number;
  /** 0..1 chance that an attack is multiplied by critMult. */
  critChance: number;
  critMult: number;
  /** Target choice: creatures first, then structures, then champions. */
  preferCreatures: boolean;
  /** Target choice: lowest health fraction before nearest. */
  preferWounded: boolean;
  /** Target choice: avoid foes that allies already crowd. */
  antiClump: boolean;
}

export interface UnitState {
  id: UnitId;
  team: TeamId;
  kind: UnitKind;
  /** Unit type for the presentation layer, such as 'zombie' or 'pepe'. */
  type: string;
  stats: UnitStats;
  x: number;
  z: number;
  /** Unit vector the body faces. */
  faceX: number;
  faceZ: number;
  hp: number;
  mana: number;
  shields: Shield[];
  statuses: Status[];
  order: Order;
  /** Foe picked while idle or advancing; kept until it dies or gets away. */
  target: UnitId | null;
  /** First tick on which it may attack again. */
  attackReadyAt: number;
}

export interface SimState {
  /** Steps done so far. Time in seconds is tick / TICK_RATE. */
  tick: number;
  /** Random generator state, so a restored match continues identically. */
  rng: number;
  nextId: UnitId;
  /** Always sorted by id. */
  units: UnitState[];
}

export interface SpawnSpec {
  team: TeamId;
  kind: UnitKind;
  type: string;
  stats: UnitStats;
  x: number;
  z: number;
  /** Lane to follow, for creatures. Default: stand idle. */
  path?: readonly Vec2[];
}

/**
 * - attack, ability: raised by curse, avoided by dodge, absorbed by shields
 * - burn: ignores curse and dodge, absorbed by shields
 * - execute: kills outright, ignoring everything
 */
export type DamageKind = 'attack' | 'ability' | 'burn' | 'execute';

/** What happened, for the presentation layer, scoring and logs. */
export type SimEvent =
  | { type: 'spawn'; tick: number; unit: UnitId }
  | {
      type: 'damage';
      tick: number;
      kind: DamageKind;
      source: UnitId | null;
      target: UnitId;
      /** Health removed. */
      hp: number;
      /** Taken by shields. */
      absorbed: number;
      crit: boolean;
      /** Avoided by a dodge; hp and absorbed are 0. */
      dodged: boolean;
    }
  | { type: 'death'; tick: number; unit: UnitId; killer: UnitId | null };

/**
 * The map. Given a wanted straight move, return where the unit ends up (walls, edges).
 * Must depend only on its arguments and use no randomness or clock.
 */
export type MoveResolver = (
  unit: Readonly<UnitState>,
  toX: number,
  toZ: number
) => Vec2;
