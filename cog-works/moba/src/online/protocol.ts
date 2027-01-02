/**
 * Messages between an online client and the match server.
 * Clients send commands (what the player wants); only the server sends results.
 */
import type { TeamId, UnitKind } from '../combat';

export const PROTOCOL_VERSION = 1;
export const MAX_PLAYERS = 10;
/** Half the side of the square test ground, in metres. The three-lane map replaces it later. */
export const ARENA_HALF = 30;
/** Largest client message the server reads, in bytes. */
export const MAX_CLIENT_MESSAGE = 512;

export interface FireballTiming {
  cooldown: number;
  chargeMaxSeconds: number;
}

/** One fixed step of player input. */
export interface PlayerCommand {
  /** Counts up by one for each command of a connection. */
  seq: number;
  /** Move direction on the ground; length is ignored. */
  wishX: number;
  wishZ: number;
  dodge: boolean;
  /** Fireball button is down. Releasing it throws. */
  charge: boolean;
  /** Ground point the player aims at. */
  aimX: number;
  aimZ: number;
}

export type ClientMessage =
  | ({ t: 'cmd' } & PlayerCommand)
  | { t: 'ping'; at: number };

/** Everything a client needs to replay its own fighter from a server state. */
export interface MotionState {
  x: number;
  z: number;
  vx: number;
  vz: number;
  facing: number;
  /** Seconds left of a dodge, or null when not dodging. */
  rollTimer: number | null;
  rollCd: number;
  rollX: number;
  rollZ: number;
  /** Seconds charged, or -1 when not charging. */
  charge: number;
  cooldown: number;
}

/** Facts about a unit that do not change, sent when a unit joins. Units that left are missing from the rows. */
export interface UnitInfo {
  id: number;
  team: TeamId;
  kind: UnitKind;
  type: string;
  maxHp: number;
}

/**
 * Changing facts about a unit. Rows are arrays because they are most of the traffic:
 * id, x, z, facing, hp, mana, charge (0 to 1, or -1), rolling (0 or 1).
 */
export type UnitRow = [
  id: number,
  x: number,
  z: number,
  facing: number,
  hp: number,
  mana: number,
  charge: number,
  rolling: number,
];

/** id, x, y, z, radius */
export type BallRow = [id: number, x: number, y: number, z: number, r: number];

export type MatchEvent =
  | { e: 'cast'; ball: number; by: number; seq: number }
  | { e: 'boom'; ball: number; x: number; z: number; hit: number | null }
  | { e: 'down'; id: number; by: number | null };

export interface WelcomeMessage {
  t: 'welcome';
  v: number;
  id: number;
  team: TeamId;
  match: string;
  /** The server sends a snapshot every this many steps. */
  snapshotEvery: number;
  /** Fireball timing, so that the client never has its own copy of the numbers. */
  spell: FireballTiming;
}

export interface RosterMessage {
  t: 'roster';
  units: UnitInfo[];
}

export interface SnapshotMessage {
  t: 'snap';
  tick: number;
  /** Last command of yours that this state includes. */
  ack: number;
  you: MotionState;
  units: UnitRow[];
  balls: BallRow[];
  events: MatchEvent[];
}

export type ServerMessage =
  | WelcomeMessage
  | RosterMessage
  | SnapshotMessage
  | { t: 'pong'; at: number }
  /** No free seat in this match. */
  | { t: 'full' };

/** Round for sending: a centimetre is far below what a player can see. */
export function round(n: number, decimals = 2): number {
  const k = 10 ** decimals;
  return Math.round(n * k) / k;
}

function finite(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

/** Parse untrusted client text. Returns null for anything malformed. */
export function parseClientMessage(text: string): ClientMessage | null {
  if (text.length > MAX_CLIENT_MESSAGE) return null;
  let m: Record<string, unknown>;
  try {
    m = JSON.parse(text) as Record<string, unknown>;
  } catch {
    return null;
  }
  if (!m || typeof m !== 'object') return null;
  if (m.t === 'ping') return finite(m.at) ? { t: 'ping', at: m.at } : null;
  if (m.t !== 'cmd') return null;
  const { seq, wishX, wishZ, aimX, aimZ } = m;
  if (!Number.isSafeInteger(seq) || (seq as number) < 1) return null;
  if (!finite(wishX) || !finite(wishZ) || !finite(aimX) || !finite(aimZ)) {
    return null;
  }
  const lim = (n: number, max: number) => Math.max(-max, Math.min(max, n));
  return {
    t: 'cmd',
    seq: seq as number,
    wishX: lim(wishX, 1),
    wishZ: lim(wishZ, 1),
    dodge: m.dodge === true,
    charge: m.charge === true,
    aimX: lim(aimX, ARENA_HALF),
    aimZ: lim(aimZ, ARENA_HALF),
  };
}
