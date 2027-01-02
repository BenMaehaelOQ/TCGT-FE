/** Connects players to one OnlineMatch. Knows connections only as `send`. */
import type { UnitId } from '../../combat';
import { FIREBALL_TIMING, OnlineMatch } from '../OnlineMatch';
import {
  parseClientMessage,
  PROTOCOL_VERSION,
  type ServerMessage,
} from '../protocol';

export interface Connection {
  send(text: string): void;
  /** Bytes still waiting to go out. */
  pending(): number;
}

/** Skip snapshots for a connection this far behind; a newer one replaces them anyway. */
const MAX_PENDING = 64 * 1024;

export class Room {
  readonly match: OnlineMatch;
  readonly name: string;
  private readonly seats = new Map<UnitId, Connection>();
  private readonly snapshotEvery: number;

  /** Everyone here knows the units up to this id. */
  private announced = 0;

  constructor(
    name: string,
    snapshotEvery: number,
    seed: number,
    creaturesPerTeam = 0
  ) {
    this.name = name;
    this.snapshotEvery = snapshotEvery;
    this.match = new OnlineMatch(seed, creaturesPerTeam);
  }

  get empty(): boolean {
    return this.seats.size === 0;
  }

  join(conn: Connection): UnitId | null {
    const seat = this.match.join();
    if (!seat) {
      send(conn, { t: 'full' });
      return null;
    }
    send(conn, {
      t: 'welcome',
      v: PROTOCOL_VERSION,
      id: seat.id,
      team: seat.team,
      match: this.name,
      snapshotEvery: this.snapshotEvery,
      spell: FIREBALL_TIMING,
    });
    send(conn, { t: 'roster', units: this.match.roster() });
    this.seats.set(seat.id, conn);
    return seat.id;
  }

  leave(id: UnitId): void {
    this.seats.delete(id);
    this.match.leave(id);
  }

  receive(id: UnitId, text: string): void {
    const m = parseClientMessage(text);
    if (!m) return;
    if (m.t === 'cmd') this.match.command(id, m);
    else {
      const conn = this.seats.get(id);
      if (conn) send(conn, { t: 'pong', at: m.at });
    }
  }

  step(): void {
    this.match.step();
    if (this.match.sim.state.tick % this.snapshotEvery !== 0) return;
    this.announceNewUnits();
    // Everyone gets the same body, so it is turned into text once.
    const { tick, units, balls, events } = this.match.takeSnapshot();
    const shared = JSON.stringify({ units, balls, events }).slice(1);
    for (const [id, conn] of this.seats) {
      if (conn.pending() > MAX_PENDING) continue;
      const own = this.match.motionOf(id);
      if (!own) continue;
      conn.send(
        `{"t":"snap","tick":${tick},"ack":${own.ack},"you":${JSON.stringify(own.you)},${shared}`
      );
    }
  }

  private announceNewUnits(): void {
    const units = this.match.roster(this.announced);
    if (units.length === 0) return;
    this.announced = units.at(-1)!.id;
    for (const conn of this.seats.values()) send(conn, { t: 'roster', units });
  }
}

function send(conn: Connection, m: ServerMessage): void {
  conn.send(JSON.stringify(m));
}
