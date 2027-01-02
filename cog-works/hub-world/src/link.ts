/**
 * Who else is in the hub. Each visitor sends where they are ten times a second.
 *
 * For now this reaches only other tabs of the same browser on the same site,
 * which is enough to see an arena player and a MOBA player together. For the
 * internet, give `HubLink` another `Wire` that goes through the game server.
 */

export type HomeGame = 'arena' | 'moba' | 'visit';
export type Motion = 'idle' | 'run' | 'air' | 'drive';

export interface VisitorState {
  readonly from: HomeGame;
  readonly fighter: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly motion: Motion;
  /** Index of the car being driven, or -1. */
  readonly car: number;
}

export interface Visitor extends VisitorState {
  readonly id: string;
  /** When it was last heard from, in seconds. */
  readonly heard: number;
}

export interface Wire {
  send(message: unknown): void;
  listen(on: (message: unknown) => void): void;
  close(): void;
}

const SEND_EVERY = 0.1;
/** Forget a visitor who went silent, such as a closed tab. */
const SILENT = 3;

export function tabWire(): Wire | null {
  if (typeof BroadcastChannel === 'undefined') return null;
  const channel = new BroadcastChannel('card-summoner-hub-world-2');
  return {
    send: (m) => channel.postMessage(m),
    listen: (on) => channel.addEventListener('message', (e) => on(e.data)),
    close: () => channel.close(),
  };
}

const HOMES: readonly unknown[] = ['arena', 'moba', 'visit'];
const MOTIONS: readonly unknown[] = ['idle', 'run', 'air', 'drive'];

/** Never trust what arrives: the same check has to hold for a server later. */
function read(data: unknown): (VisitorState & { id: string }) | { id: string; bye: true } | null {
  if (typeof data !== 'object' || data === null) return null;
  const m = data as Record<string, unknown>;
  if (typeof m.id !== 'string' || m.id.length > 64) return null;
  if (m.bye === true) return { id: m.id, bye: true };
  const numbers = [m.x, m.y, m.z, m.yaw, m.car];
  if (!numbers.every((n) => typeof n === 'number' && Number.isFinite(n))) return null;
  if (!HOMES.includes(m.from)) return null;
  if (typeof m.fighter !== 'string' || !MOTIONS.includes(m.motion)) return null;
  return data as VisitorState & { id: string };
}

export class HubLink {
  readonly others = new Map<string, Visitor>();
  private readonly id: string;
  private readonly wire: Wire | null;
  private now = 0;
  private sent = -Infinity;
  private here = false;

  constructor(wire: Wire | null, id: string = crypto.randomUUID()) {
    this.wire = wire;
    this.id = id;
    wire?.listen((data) => {
      const m = read(data);
      if (!m || m.id === this.id) return;
      if ('bye' in m) this.others.delete(m.id);
      else this.others.set(m.id, { ...m, heard: this.now });
    });
  }

  /** Call every frame, also while away from the hub (`mine` is null then). */
  update(dt: number, mine: VisitorState | null): void {
    this.now += dt;
    for (const [id, v] of this.others) {
      if (this.now - v.heard > SILENT) this.others.delete(id);
    }
    if (!mine) {
      if (this.here) this.wire?.send({ id: this.id, bye: true });
      this.here = false;
      return;
    }
    if (this.here && this.now - this.sent < SEND_EVERY) return;
    this.here = true;
    this.sent = this.now;
    this.wire?.send({ id: this.id, ...mine });
  }

  close(): void {
    this.update(0, null);
    this.wire?.close();
  }
}
