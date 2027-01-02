/** Moving on foot and by car. No graphics, so it can be tested alone. */
import { CITY, SOLIDS, type City, type Place, type Solid } from './layout';

export interface Spot {
  x: number;
  y: number;
  z: number;
}

/** Longest step; a faster mover is moved in several. */
const STEP = 1 / 60;
/** Below this, a mover has left the island for good. */
export const LOST_Y = -30;

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Height of a solid's top at a place on it. */
export function topAt(s: Solid, x: number, z: number): number {
  if (!s.rise) return s.top;
  const along = s.rise[1] === 'x' ? (x - s.x) / s.hx : (z - s.z) / s.hz;
  return (s.top * (1 + clamp(s.rise[0] === '+' ? along : -along, -1, 1))) / 2;
}

const isOver = (s: Solid, x: number, z: number) =>
  Math.abs(x - s.x) <= s.hx && Math.abs(z - s.z) <= s.hz;

/** The highest floor no more than `step` above `y`, or -Infinity past the edge. */
export function floorAt(
  x: number,
  z: number,
  y: number,
  step: number,
  solids: readonly Solid[] = SOLIDS,
  half = CITY.half
): number {
  let floor = Math.abs(x) <= half && Math.abs(z) <= half && y >= -step ? 0 : -Infinity;
  for (const s of solids) {
    if (!isOver(s, x, z)) continue;
    const top = topAt(s, x, z);
    if (top <= y + step && top > floor) floor = top;
  }
  return floor;
}

/** Moves a disc out of every solid that is higher than `step` above its feet. */
export function pushOut(
  at: Spot,
  r: number,
  step: number,
  solids: readonly Solid[] = SOLIDS
): { x: number; z: number } | null {
  let hit: { x: number; z: number } | null = null;
  for (const s of solids) {
    const dx = at.x - s.x;
    const dz = at.z - s.z;
    if (Math.abs(dx) >= s.hx + r || Math.abs(dz) >= s.hz + r) continue;
    const nx = clamp(dx, -s.hx, s.hx);
    const nz = clamp(dz, -s.hz, s.hz);
    if (topAt(s, s.x + nx, s.z + nz) <= at.y + step) continue;
    let ox = dx - nx;
    let oz = dz - nz;
    const d = Math.hypot(ox, oz);
    if (d >= r) continue;
    let out = r - d;
    if (d > 0) {
      ox /= d;
      oz /= d;
    } else {
      // Center inside: leave by the nearest side
      const roomX = s.hx - Math.abs(dx);
      const roomZ = s.hz - Math.abs(dz);
      ox = roomX < roomZ ? Math.sign(dx) || 1 : 0;
      oz = roomX < roomZ ? 0 : Math.sign(dz) || 1;
      out = Math.min(roomX, roomZ) + r;
    }
    at.x += ox * out;
    at.z += oz * out;
    hit = { x: ox, z: oz };
  }
  return hit;
}

/** Share of the way from `from` to `to` that is free of solids. */
export function clearShare(from: Spot, to: Spot, solids: readonly Solid[] = SOLIDS): number {
  const n = 24;
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const x = from.x + (to.x - from.x) * t;
    const y = from.y + (to.y - from.y) * t;
    const z = from.z + (to.z - from.z) * t;
    if (solids.some((s) => isOver(s, x, z) && y < topAt(s, x, z))) return (i - 1) / n;
  }
  return 1;
}

function inSteps(dt: number, step: (dt: number) => void): void {
  const n = Math.max(1, Math.ceil(dt / STEP - 1e-9));
  for (let i = 0; i < n; i++) step(dt / n);
}

export interface RunnerFeel {
  speed: number;
  jumpSpeed: number;
  secondJumpSpeed: number;
  gravity: number;
}

const RUNNER_R = 0.45;
const RUNNER_STEP = 0.6;

export class Runner {
  readonly at: Spot = { x: 0, y: 0, z: 0 };
  yaw = 0;
  vy = 0;
  grounded = true;
  private vx = 0;
  private vz = 0;
  private jumpsLeft = 2;
  private readonly feel: RunnerFeel;
  private readonly city: City;

  constructor(feel: RunnerFeel, city: City = CITY) {
    this.feel = feel;
    this.city = city;
  }

  get speed(): number {
    return Math.hypot(this.vx, this.vz);
  }

  place(p: Place, y: number): void {
    Object.assign(this.at, { x: p.x, y, z: p.z });
    this.yaw = p.yaw;
    this.vx = this.vy = this.vz = 0;
    this.grounded = false;
    this.jumpsLeft = 1;
  }

  /** `wish` is a direction on the ground, at most 1 long. */
  update(dt: number, wish: { x: number; z: number }, jump: boolean): void {
    if (jump && this.jumpsLeft > 0) {
      this.vy = this.jumpsLeft === 2 ? this.feel.jumpSpeed : this.feel.secondJumpSpeed;
      this.jumpsLeft--;
      this.grounded = false;
    }
    if (wish.x || wish.z) {
      const turn = wrap(Math.atan2(wish.x, wish.z) - this.yaw);
      this.yaw = wrap(this.yaw + turn * Math.min(1, 12 * dt));
    }
    inSteps(dt, (t) => {
      const grip = Math.min(1, (this.grounded ? 12 : 3) * t);
      this.vx += (wish.x * this.feel.speed - this.vx) * grip;
      this.vz += (wish.z * this.feel.speed - this.vz) * grip;
      this.at.x += this.vx * t;
      this.at.z += this.vz * t;
      pushOut(this.at, RUNNER_R, RUNNER_STEP);
      this.fall(t);
    });
  }

  private fall(t: number): void {
    const { at } = this;
    const before = at.y;
    if (!this.grounded) this.vy -= this.feel.gravity * t;
    const floor = floorAt(at.x, at.z, before, RUNNER_STEP);
    at.y += this.vy * t;
    // Down a slope or a small step the feet stay on the ground
    const reach = this.grounded ? RUNNER_STEP : 0;
    if (this.vy <= 0 && at.y <= floor + reach) {
      at.y = floor;
      this.vy = 0;
      this.grounded = true;
      this.jumpsLeft = 2;
      const pad = this.city.pads.find(
        (p) => floor < 0.1 && Math.hypot(p.x - at.x, p.z - at.z) < p.r
      );
      if (pad) {
        this.vy = pad.power;
        this.grounded = false;
        this.jumpsLeft = 1;
      }
    } else if (this.grounded) {
      this.grounded = false;
      this.jumpsLeft = Math.min(this.jumpsLeft, 1);
    }
  }
}

/** GUESS: an arcade car, not a realistic one. */
export const CAR = {
  topSpeed: 34,
  reverse: 10,
  accel: 20,
  brake: 42,
  drag: 7,
  steer: 2.5,
  gravity: 24,
  r: 1.5,
  step: 0.45,
} as const;

export class Car {
  readonly at: Spot = { x: 0, y: 0, z: 0 };
  yaw = 0;
  /** Forward speed; negative when reversing. */
  speed = 0;
  vy = 0;
  grounded = true;
  /** Nose up, for drawing. */
  pitch = 0;

  constructor(p: Place) {
    this.place(p);
  }

  place(p: Place): void {
    Object.assign(this.at, { x: p.x, y: 0, z: p.z });
    this.yaw = p.yaw;
    this.speed = this.vy = this.pitch = 0;
    this.grounded = true;
  }

  /** `gas` and `turn` from -1 to 1; positive turns right. */
  update(dt: number, gas: number, turn: number): void {
    inSteps(dt, (t) => this.step(t, gas, turn));
  }

  private step(t: number, gas: number, turn: number): void {
    const { at } = this;
    if (this.grounded) {
      const slowing = gas * this.speed < 0;
      if (gas) this.speed += gas * (slowing ? CAR.brake : CAR.accel) * t;
      else this.speed -= Math.sign(this.speed) * Math.min(Math.abs(this.speed), CAR.drag * t);
      this.speed = clamp(this.speed, -CAR.reverse, CAR.topSpeed);
      // No turning on the spot
      const bite = clamp(this.speed / 9, -1, 1);
      this.yaw = wrap(this.yaw - turn * CAR.steer * bite * t);
    }
    const fx = Math.sin(this.yaw);
    const fz = Math.cos(this.yaw);
    at.x += fx * this.speed * t;
    at.z += fz * this.speed * t;
    const wall = pushOut(at, CAR.r, CAR.step);
    if (wall) {
      // Straight on bounces back; at an angle it scrapes along
      const into = -(wall.x * fx + wall.z * fz) * Math.sign(this.speed);
      if (into > 0.7) this.speed *= -0.25;
      else this.speed *= 1 - Math.max(0, into) * 6 * t;
    }

    const floor = floorAt(at.x, at.z, at.y, CAR.step);
    const flying = this.vy - CAR.gravity * t;
    const y = at.y + flying * t;
    if (y > floor + 0.02) {
      at.y = y;
      this.vy = flying;
      this.grounded = false;
      this.pitch += (clamp(this.vy / 40, -0.5, 0.4) - this.pitch) * Math.min(1, 3 * t);
    } else {
      // Keep the climb of a ramp, so the car leaves its end in an arc
      this.vy = this.grounded ? clamp((floor - at.y) / t, -20, Math.abs(this.speed) * 0.5) : 0;
      at.y = floor;
      this.grounded = true;
      const climb = Math.atan2(this.vy, Math.max(4, Math.abs(this.speed)));
      this.pitch += (climb * Math.sign(this.speed || 1) - this.pitch) * Math.min(1, 14 * t);
    }
  }
}
