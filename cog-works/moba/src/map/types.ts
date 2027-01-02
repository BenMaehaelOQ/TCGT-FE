/** Map data types. Meters, flat ground. +x is east, +z is south, as in the arena game. */

export type Team = 'blue' | 'red';
export type LaneId = 'top' | 'mid' | 'bot';

export interface Point {
  readonly x: number;
  readonly z: number;
}

export type GroundKind = 'base' | 'lane' | 'river' | 'jungle';

/**
 * A piece of walkable ground: everything within `r` of the line through
 * `points`. One point makes a disc. Whatever no piece or pit covers is wall.
 */
export interface Ground {
  readonly kind: GroundKind;
  readonly r: number;
  readonly points: readonly Point[];
}

/** A hole in the terrain, shaped like `Ground`. It replaces ground and wall alike. */
export interface VoidPit {
  readonly r: number;
  readonly points: readonly Point[];
}

export type StructureKind = 'tower' | 'core';
/** Order in which a lane's towers meet an attacker; `core` towers guard the core. */
export type TowerTier = 'outer' | 'inner' | 'base' | 'core';

/** Something solid that stands on the map until it is destroyed. */
export interface Structure extends Point {
  readonly id: string;
  readonly kind: StructureKind;
  readonly team: Team;
  /** Body radius; walking is blocked inside it. */
  readonly r: number;
  /** Null for the core and the two towers beside it. */
  readonly lane: LaneId | null;
  readonly tier: TowerTier | null;
}

/** A jungle clearing where neutral creatures can live. */
export interface Camp extends Point {
  readonly id: string;
  /** The team whose half it lies in. */
  readonly side: Team;
  readonly r: number;
}

export interface MobaMap {
  readonly id: string;
  /** Raise when a position changes, so client and server can tell they differ. */
  readonly version: number;
  /** The map runs from -halfSize to +halfSize on x and z. */
  readonly halfSize: number;
  readonly ground: readonly Ground[];
  /** Walkers keep clear of these, but a push or a jump carries a unit in. */
  readonly voids: readonly VoidPit[];
  readonly structures: readonly Structure[];
  readonly camps: readonly Camp[];
  /** Waypoints from the blue side to the red side. */
  readonly lanes: Readonly<Record<LaneId, readonly Point[]>>;
  /** Five places per team. */
  readonly spawns: Readonly<Record<Team, readonly Point[]>>;
}
