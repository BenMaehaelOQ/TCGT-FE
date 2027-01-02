/**
 * Fireball flight numbers with no graphics: launch arc, gravity and hit radius.
 * Shared by FireballSystem (single player) and the online match, so both fly the same ball.
 */
export interface FlightVec {
  x: number;
  y: number;
  z: number;
}

/** Launch height above the caster's feet. */
export const FIREBALL_LAUNCH_Y = 1.25;
/** Ball-to-target distance that counts as a hit. */
export const FIREBALL_HIT_RADIUS = 1.2;
/** The ball lands when it is this close to the floor. */
export const FIREBALL_FLOOR_GAP = 0.2;

const GRAVITY = 14;
/** Lighter gravity for a beat after launch. */
const HOLD_GRAVITY = 4;
const HOLD_SECONDS = 0.08;

function flatSpeed(frac: number): number {
  return 11 + frac * 4;
}

/** Launch velocity from `origin` (already at launch height) toward `target`. */
export function launchFireball(
  origin: FlightVec,
  target: FlightVec,
  frac: number
): FlightVec {
  let dx = target.x - origin.x;
  let dz = target.z - origin.z;
  const flatDist = Math.hypot(dx, dz);
  if (flatDist < 0.4) {
    dx = 0;
    dz = -1;
  }
  const speed = flatSpeed(frac);
  const flightT = Math.max(0.35, flatDist / speed);
  const loft = (0.5 * GRAVITY * flightT) / 2 + Math.min(2.2, flatDist * 0.08);
  const len = Math.hypot(dx, dz);
  return { x: (dx / len) * speed, y: loft, z: (dz / len) * speed };
}

/**
 * Launch velocity that comes down on `target`, for aiming with a pointer. The arena's own
 * arc suits its fixed 5.5 m aim: it flies past nearer points and falls short of far ones.
 */
export function launchFireballAt(
  origin: FlightVec,
  target: FlightVec,
  frac: number
): FlightVec {
  const v = launchFireball(origin, target, frac);
  const dist = Math.hypot(target.x - origin.x, target.z - origin.z);
  const t = Math.max(HOLD_SECONDS, dist / flatSpeed(frac));
  const held =
    (GRAVITY - HOLD_GRAVITY) * HOLD_SECONDS * (t - HOLD_SECONDS / 2);
  v.y = (target.y - origin.y + 0.5 * GRAVITY * t * t - held) / t;
  return v;
}

/** Ball size from charge. */
export function fireballRadius(frac: number): number {
  return 0.22 + frac * 0.38;
}

/** Advance one step in place. `age` is the ball's age after this step. */
export function stepFireball(
  pos: FlightVec,
  vel: FlightVec,
  age: number,
  dt: number
): void {
  // Ballistic arc — hold loft a beat, then gravity
  const g = age < HOLD_SECONDS ? HOLD_GRAVITY : GRAVITY;
  vel.y -= g * dt;
  pos.x += vel.x * dt;
  pos.y += vel.y * dt;
  pos.z += vel.z * dt;
}
