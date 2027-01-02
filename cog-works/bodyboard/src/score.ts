/** Tricks, combos and stoke. Every number here is a GUESS, tuned by playing. */

/** Seconds of plain riding before a combo is banked. */
export const COMBO_HOLD = 3;
const STOKED_FOR = 8;

export interface AirTurns {
  /** Full turns done in this jump. */
  readonly spin: number;
  readonly roll: number;
  readonly flip: number;
  /** Seconds held upside down. */
  readonly invert: number;
}

export interface Trick {
  readonly name: string;
  readonly points: number;
}

const TIMES = ['', '', 'Double ', 'Triple ', 'Quad '];
const times = (n: number) => TIMES[n] ?? `${n}x `;
/** Each further turn in one jump is worth more than the one before. */
const climb = (n: number, each: number) => (each * n * (n + 1)) / 2;

export function nameAir(t: AirTurns): Trick {
  const parts: string[] = [];
  let points = 100;
  if (t.spin && t.roll) {
    parts.push(`${times(Math.min(t.spin, t.roll))}ARS`);
    if (t.spin > t.roll) parts.push(`${(t.spin - t.roll) * 360}`);
    if (t.roll > t.spin) parts.push(`${times(t.roll - t.spin)}El Rollo`);
    points += 1.4 * (climb(t.spin, 300) + climb(t.roll, 400));
  } else if (t.spin) {
    parts.push(`Air ${t.spin * 360}`);
    points += climb(t.spin, 300);
  } else if (t.roll) {
    parts.push(`${times(t.roll)}El Rollo`);
    points += climb(t.roll, 400);
  }
  if (t.flip) {
    parts.push(`${times(t.flip)}Flip`);
    points += climb(t.flip, 500);
  }
  if (t.invert >= 0.25) {
    parts.push('Invert');
    points += 600 * t.invert;
  }
  return { name: parts.join(' + ') || 'Air', points: round(points) };
}

const round = (n: number) => Math.round(n / 10) * 10;

export class Score {
  /** Banked. A wipeout can't take it. */
  total = 0;
  pending = 0;
  names: string[] = [];
  /** Seconds left before the open combo is banked. */
  hold = 0;
  /** 0 to 1. At 1 the rider is stoked and everything counts double. */
  stoke = 0;
  stoked = 0;
  bestCombo = 0;

  get multiplier(): number {
    return Math.max(1, this.names.length);
  }

  get combo(): number {
    return Math.round(this.pending * this.multiplier);
  }

  /** The same trick again in one combo is worth half as much each time. */
  add(trick: Trick): number {
    const again = this.names.filter((n) => n === trick.name).length;
    const points = round((trick.points / 2 ** again) * (this.stoked > 0 ? 2 : 1));
    this.names.push(trick.name);
    this.pending += points;
    this.hold = COMBO_HOLD;
    if (this.stoked <= 0) {
      this.stoke = Math.min(1, this.stoke + (trick.points / 2 ** again) / 2500);
      if (this.stoke >= 1) this.stoked = STOKED_FOR;
    }
    return points;
  }

  /** Points that build up while something lasts, such as a barrel. */
  drip(points: number): void {
    this.pending += points * (this.stoked > 0 ? 2 : 1);
    this.hold = COMBO_HOLD;
  }

  /** Returns what was banked, 0 if nothing was. */
  update(dt: number, busy: boolean): number {
    if (this.stoked > 0) {
      this.stoked = Math.max(0, this.stoked - dt);
      this.stoke = this.stoked / STOKED_FOR;
    }
    if (!this.names.length || busy) return 0;
    this.hold -= dt;
    return this.hold <= 0 ? this.bank() : 0;
  }

  bank(): number {
    const won = this.combo;
    this.total += won;
    this.bestCombo = Math.max(this.bestCombo, won);
    this.drop();
    return won;
  }

  /** A wipeout loses the open combo and the stoke. */
  lose(): number {
    const lost = this.combo;
    this.drop();
    this.stoke = 0;
    this.stoked = 0;
    return lost;
  }

  private drop(): void {
    this.pending = 0;
    this.names = [];
    this.hold = 0;
  }
}
