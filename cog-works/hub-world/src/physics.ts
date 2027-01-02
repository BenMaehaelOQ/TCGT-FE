/** Moving on foot and by car. No graphics, so it can be tested alone. */
import {
  HALF,
  PADS,
  SEA_Y,
  SOLIDS,
  WALLS,
  WHIRLPOOL,
  isInside,
  landAt,
  nearestEdge,
  type Place,
  type Solid,
} from './layout';

export interface Spot {
  x: number;
  y: number;
  z: number;
}

/** Longest step; a faster mover is moved in several. */
const STEP = 1 / 60;
/** In the sea: below the cliffs on every side. */
export const LOST_Y = SEA_Y;

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Height of a solid's top at a place on it. */
export function topAt(s: Solid, x: number, z: number): number {
  if (!s.slope) return s.top;
  const { x0, z0, y0, dx, dz, length } = s.slope;
  return y0 + (s.top - y0) * clamp(((x - x0) * dx + (z - z0) * dz) / length, 0, 1);
}

const isNear = (s: Solid, x: number, z: number, r: number) => {
  const reach = s.r + r;
  const dx = x - s.x;
  const dz = z - s.z;
  return dx * dx + dz * dz <= reach * reach;
};

const isOver = (s: Solid, x: number, z: number) => isNear(s, x, z, 0) && isInside(s.points, x, z);

const isOnLand = (x: number, z: number) => Math.abs(x) <= HALF && Math.abs(z) <= HALF;

/** Whether the sea at x, z is the whirlpool. */
export const isInWhirlpool = (x: number, z: number) =>
  Math.hypot(x - WHIRLPOOL.x, z - WHIRLPOOL.z) < WHIRLPOOL.r;

/** The highest floor no more than `step` above `y`, or -Infinity past the cliff. */
export function floorAt(x: number, z: number, y: number, step: number): number {
  const land = isOnLand(x, z) ? landAt(x, z) : -Infinity;
  let floor = land <= y + step ? land : -Infinity;
  for (const s of SOLIDS) {
    if (!isOver(s, x, z)) continue;
    const top = topAt(s, x, z);
    if (top <= y + step && top > floor) floor = top;
  }
  return floor;
}

/** Moves a disc out of every solid that is higher than `step` above its feet. */
export function pushOut(at: Spot, r: number, step: number): { x: number; z: number } | null {
  let hit: { x: number; z: number } | null = null;
  for (const s of SOLIDS) {
    if (at.y + step >= s.top || !isNear(s, at.x, at.z, r)) continue;
    const inside = isInside(s.points, at.x, at.z);
    const edge = nearestEdge(s.points, at.x, at.z);
    if (!inside && edge.d >= r) continue;
    const top = inside ? topAt(s, at.x, at.z) : topAt(s, edge.x, edge.z);
    if (top <= at.y + step || edge.d === 0) continue;
    // Away from the wall, or through it when the center got inside
    const way = (inside ? -1 : 1) / edge.d;
    const out = { x: (at.x - edge.x) * way, z: (at.z - edge.z) * way };
    at.x = edge.x + out.x * r;
    at.z = edge.z + out.z * r;
    hit = out;
  }
  return hit;
}

/** Share of the way from `from` to `to` that no building, ramp or hillside covers. */
export function clearShare(from: Spot, to: Spot): number {
  const reach = Math.hypot(to.x - from.x, to.z - from.z);
  const walls = WALLS.filter((s) => isNear(s, from.x, from.z, reach));
  const n = 24;
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const x = from.x + (to.x - from.x) * t;
    const y = from.y + (to.y - from.y) * t;
    const z = from.z + (to.z - from.z) * t;
    if (isOnLand(x, z) && y < landAt(x, z) + 0.25) return (i - 1) / n;
    if (walls.some((s) => y < s.top && isOver(s, x, z) && y < topAt(s, x, z))) return (i - 1) / n;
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

  constructor(feel: RunnerFeel) {
    this.feel = feel;
  }

  get speed(): number {
    return Math.hypot(this.vx, this.vz);
  }

  /** `height` is above the ground there. */
  place(p: Place, height: number): void {
    this.put(p, landAt(p.x, p.z) + height);
  }

  put(p: Place, y: number): void {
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
      const pad = PADS.find(
        (p) => Math.abs(floor - p.y) < 1 && Math.hypot(p.x - at.x, p.z - at.z) < p.r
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
    Object.assign(this.at, { x: p.x, y: landAt(p.x, p.z), z: p.z });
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
