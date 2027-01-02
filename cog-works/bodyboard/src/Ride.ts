/** One rider on the wave: steering, speed, jumps, barrels and falls. No graphics. */
import { Score, nameAir, type Trick } from './score';
import {
  PEEL,
  cover,
  facePoint,
  mix,
  sectionAt,
  sliceAt,
  smoothstep,
  type Section,
  type Slice,
} from './wave';

/** What the player holds down. */
export interface Controls {
  /** -1 back towards the curl, 1 away from it. */
  x: number;
  /** -1 down the face, 1 up it. */
  y: number;
  jump: boolean;
  trick: boolean;
}

export type RideEvent =
  | { type: 'trick'; name: string; points: number }
  | { type: 'launch' | 'land' | 'snap' }
  | { type: 'bank'; points: number }
  | { type: 'wipeout'; why: string; lost: number };

export type Mode = 'ride' | 'air' | 'wipeout';
type Axis = 'spin' | 'roll' | 'flip';

interface Turn {
  done: number;
  /** 0 to 1 through the turn in progress. */
  part: number;
  /** -1 or 1 while turning, 0 when not. */
  dir: number;
}

const STEP = 1 / 120;
const GRAVITY = 11;
const DRAG = 0.05;
/** Where a jump comes down, and where a new wave starts. */
const LAND_U = 0.5;
const START_D = 15;
const WIPEOUT_SECONDS = 1.3;
/** Closer to the curl than this and the white water has you. */
const CAUGHT = 1;
/** Seconds for one full turn in the air. */
export const TURN_SECONDS: Record<Axis, number> = { spin: 0.5, roll: 0.58, flip: 0.66 };
/** A turn that is this far done when you land still counts. */
const NEARLY = 0.78;
/** A turn that has only just begun is let go. */
const BARELY = 0.14;
const FACE_SPIN_SECONDS = 0.6;
const COVERED = 0.55;

const newTurn = (): Turn => ({ done: 0, part: 0, dir: 0 });

export class Ride {
  /** How far the curl has run, metres. */
  curl = 0;
  d = START_D;
  u = 0.6;
  speed = 11;
  /** 0 along the wave, positive up the face, radians. */
  heading = -0.3;
  mode: Mode = 'ride';
  /** Height above the flat water in a jump, and how fast it changes. */
  y = 0;
  vy = 0;
  /** 0 to 1 through a jump, from the lip back to the face. */
  flight = 0;
  airTime = 0;
  /** Crouched for speed and a higher jump, 0 to 1. */
  tuck = 0;
  /** 0 to 1 through a spin on the face, or 0. */
  faceSpin = 0;
  barrel = 0;
  lastBarrel = 0;
  readonly turns: Record<Axis, Turn> = { spin: newTurn(), roll: newTurn(), flip: newTurn() };
  inverted = false;
  readonly score = new Score();
  section: Section = sectionAt(0);
  slice: Slice = sliceAt(START_D, this.section);

  private events: RideEvent[] = [];
  private invert = 0;
  private flightSeconds = 1;
  private down = 0;
  private left = 0;
  private sinceSnap = 9;
  private readonly was: Controls = { x: 0, y: 0, jump: false, trick: false };
  /** A key held since before the jump does nothing until it is let go. */
  private stale = { x: false, y: false, jump: false };

  /** What happened since the last call. */
  takeEvents(): RideEvent[] {
    const out = this.events;
    this.events = [];
    return out;
  }

  get inBarrel(): boolean {
    return this.barrel > 0;
  }

  update(dt: number, c: Controls): void {
    this.left += Math.min(dt, 0.25);
    while (this.left >= STEP) {
      this.left -= STEP;
      this.step(STEP, c);
    }
  }

  private step(dt: number, c: Controls): void {
    this.curl += PEEL * dt;
    this.section = sectionAt(this.curl);
    this.slice = sliceAt(this.d, this.section);
    if (this.mode === 'ride') this.rideStep(dt, c);
    else if (this.mode === 'air') this.airStep(dt, c);
    else this.downStep(dt);
    Object.assign(this.was, c);
    const won = this.score.update(dt, this.mode === 'air' || this.inBarrel);
    if (won) this.events.push({ type: 'bank', points: won });
  }

  private rideStep(dt: number, c: Controls): void {
    const w = this.slice;
    const covered = cover(w);
    const stall = c.x < -0.3 && Math.abs(c.y) < 0.3 ? -c.x : 0;

    // Point where the stick points, more or less
    let want = 0;
    if (c.y > 0.3) want = mix(1.15, 0.7, Math.max(0, c.x)) * c.y + Math.max(0, -c.x) * 0.5;
    else if (c.y < -0.3) want = mix(0.95, 0.55, Math.max(0, c.x)) * c.y - Math.max(0, -c.x) * 0.5;
    else want = (0.45 - this.u) * 0.7;
    if (covered > 0.2 && this.u > 0.6) want = Math.min(want, (0.6 - this.u) * 3);
    const turn = (3.8 - this.tuck) * dt;
    this.heading += Math.min(turn, Math.max(-turn, want - this.heading));

    this.tuck = Math.min(1, Math.max(0, this.tuck + (c.jump ? dt / 0.45 : -dt / 0.2)));

    // The wave pushes hardest by the curl; going down adds speed, going up costs it
    const push = mix(7.6, 1.6, smoothstep(6, 46, this.d));
    const slope = Math.sin(Math.max(0.15, this.u) * w.steep);
    this.speed +=
      dt *
      (push +
        Math.max(0, c.x) * 2.4 -
        stall * 6.5 -
        Math.sin(this.heading) * slope * 7.5 -
        DRAG * (1 - 0.2 * this.tuck) * this.speed * this.speed -
        (this.u < 0 ? 5 : 0));
    this.speed = Math.min(20, Math.max(5.2, this.speed));

    this.d += (this.speed * Math.cos(this.heading) - PEEL) * dt;
    this.d = Math.min(62, this.d);
    this.u += (this.speed * Math.sin(this.heading) * dt) / w.length;
    if (this.u < -0.12) this.u = -0.12;

    this.sinceSnap += dt;
    this.spinOnFace(dt, c);
    this.rideBarrel(dt, covered);
    if (this.d < CAUGHT) {
      this.fall('Caught by the white water');
      return;
    }
    if (covered > 0.2) this.u = Math.min(this.u, 0.84);
    else if (this.u >= 1) this.hitLip();
  }

  private spinOnFace(dt: number, c: Controls): void {
    if (!this.faceSpin) {
      if (c.trick && !this.was.trick) this.faceSpin = 0.001;
      return;
    }
    this.faceSpin += dt / FACE_SPIN_SECONDS;
    this.speed -= 2.5 * dt;
    if (this.faceSpin < 1) return;
    this.faceSpin = 0;
    this.land({ name: this.inBarrel ? 'Barrel 360' : '360', points: this.inBarrel ? 500 : 200 });
  }

  private rideBarrel(dt: number, covered: number): void {
    if (covered >= COVERED) {
      // Deeper pays more
      const deep = 1 - smoothstep(CAUGHT, 7, this.d);
      const before = Math.floor(this.barrel);
      this.barrel += dt;
      if (this.barrel > 0.4) this.score.drip((250 + 350 * deep) * dt);
      if (Math.floor(this.barrel) > before) this.land({ name: 'Barrel', points: 300 });
    } else if (this.barrel) {
      this.lastBarrel = this.barrel;
      this.barrel = 0;
    }
  }

  private hitLip(): void {
    const up = this.speed * Math.sin(this.heading);
    if (this.tuck > 0.15 && up > 2 && !this.faceSpin) {
      this.mode = 'air';
      this.y = this.slice.height;
      this.vy = Math.min(10.5, 2.8 + up * 0.42 + this.tuck * 2.2);
      const fallTo = facePoint(this.slice, LAND_U).y;
      this.flightSeconds =
        (this.vy + Math.sqrt(this.vy ** 2 + 2 * GRAVITY * (this.y - fallTo))) / GRAVITY;
      this.speed = Math.max(PEEL + 0.4, this.speed * Math.cos(this.heading));
      this.airTime = 0;
      this.flight = 0;
      this.invert = 0;
      this.tuck = 0;
      for (const t of Object.values(this.turns)) Object.assign(t, newTurn());
      this.stale = { x: true, y: true, jump: true };
      this.events.push({ type: 'launch' });
      return;
    }
    // Without a jump the board comes round off the lip
    this.u = 0.985;
    this.heading = -0.75;
    if (up > 4.5 && this.sinceSnap > 0.8) {
      this.events.push({ type: 'snap' });
      this.land({ name: 'Snap', points: 150 });
      this.speed *= 0.95;
    }
    this.sinceSnap = 0;
  }

  private airStep(dt: number, c: Controls): void {
    this.airTime += dt;
    this.vy -= GRAVITY * dt;
    this.y += this.vy * dt;
    this.flight = Math.min(1, this.airTime / this.flightSeconds);
    this.d = Math.min(62, this.d + (this.speed - PEEL) * dt);

    if (Math.abs(c.x) < 0.3) this.stale.x = false;
    if (Math.abs(c.y) < 0.3) this.stale.y = false;
    if (!c.jump) this.stale.jump = false;
    const { spin, roll, flip } = this.turns;
    this.inverted = c.trick && !spin.dir && !roll.dir && !flip.dir;
    if (this.inverted) this.invert += dt;
    else if (!c.trick) {
      if (!spin.dir && !this.stale.x && Math.abs(c.x) >= 0.5) spin.dir = Math.sign(c.x);
      if (!flip.dir && !roll.dir && !this.stale.y && Math.abs(c.y) >= 0.5) flip.dir = Math.sign(c.y);
      if (!roll.dir && !flip.dir && !this.stale.jump && c.jump) roll.dir = 1;
    }
    for (const axis of ['spin', 'roll', 'flip'] as const) {
      const t = this.turns[axis];
      if (!t.dir) continue;
      t.part += dt / TURN_SECONDS[axis];
      if (t.part >= 1) {
        t.done++;
        t.part = 0;
        t.dir = 0;
      }
    }
    if (this.vy < 0 && this.y <= facePoint(this.slice, LAND_U).y) this.touchDown();
  }

  private touchDown(): void {
    const count = { spin: 0, roll: 0, flip: 0 };
    let bad = false;
    for (const axis of ['spin', 'roll', 'flip'] as const) {
      const t = this.turns[axis];
      count[axis] = t.done + (t.part >= NEARLY ? 1 : 0);
      if (t.dir && t.part > BARELY && t.part < NEARLY) bad = true;
      Object.assign(t, newTurn());
    }
    this.inverted = false;
    if (bad) {
      this.fall('Landed mid-turn');
      return;
    }
    this.mode = 'ride';
    this.u = LAND_U;
    this.heading = -0.5;
    this.speed = Math.max(this.speed + 1.5, 11.5);
    this.events.push({ type: 'land' });
    this.land(nameAir({ ...count, invert: this.invert }));
  }

  private land(trick: Trick): void {
    const points = this.score.add(trick);
    this.events.push({ type: 'trick', name: trick.name, points });
  }

  private fall(why: string): void {
    this.mode = 'wipeout';
    this.down = WIPEOUT_SECONDS;
    this.barrel = 0;
    this.faceSpin = 0;
    this.tuck = 0;
    this.events.push({ type: 'wipeout', why, lost: this.score.lose() });
  }

  /** Under for a moment, then back on the wave, ahead of the curl. */
  private downStep(dt: number): void {
    this.down -= dt;
    this.d -= PEEL * 0.45 * dt;
    if (this.down > 0) return;
    this.mode = 'ride';
    this.d = Math.max(START_D, this.section.hollow + 5);
    this.u = 0.6;
    this.speed = 11;
    this.heading = -0.3;
  }
}
