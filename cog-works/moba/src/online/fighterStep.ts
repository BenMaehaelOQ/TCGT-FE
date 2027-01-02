/**
 * One fixed step of a fighter's movement and Fireball charge.
 * The server runs it to decide, and the owner's browser runs the same code to predict.
 */
import { emptyMoveIntent } from '../../../game/src/actor/MoveIntent';
import { FighterBody } from '../../../game/src/actor/FighterBody';
import { STEP_SECONDS } from '../combat';
import { ARENA_HALF, round } from './protocol';
import type { FireballTiming, MotionState, PlayerCommand } from './protocol';

export interface OnlineFighter {
  body: FighterBody;
  charge: number;
  cooldown: number;
}

export function createFighter(x = 0, z = 0): OnlineFighter {
  const body = new FighterBody({ groundY: 0 });
  body.respawnAt({ x, y: 0, z }, 0);
  return { body, charge: -1, cooldown: 0 };
}

/** Advance one tick. Returns the charge (0 to 1) when this step throws, else null. */
export function stepFighter(
  f: OnlineFighter,
  cmd: PlayerCommand | null,
  spell: FireballTiming
): number | null {
  f.cooldown = Math.max(0, f.cooldown - STEP_SECONDS);

  let thrown: number | null = null;
  // A missing command keeps the charge: one late packet must not throw the ball.
  if (cmd) {
    if (f.charge < 0) {
      if (cmd.charge && f.cooldown <= 0 && !f.body.rolling) f.charge = 0;
    } else if (cmd.charge) {
      f.charge = Math.min(spell.chargeMaxSeconds, f.charge + STEP_SECONDS);
    } else {
      thrown = f.charge / spell.chargeMaxSeconds;
      f.charge = -1;
      f.cooldown = spell.cooldown;
    }
  }

  const intent = emptyMoveIntent();
  if (cmd) {
    intent.wishX = cmd.wishX;
    intent.wishZ = cmd.wishZ;
    intent.dodgePressed = cmd.dodge;
  }
  f.body.setCasting(f.charge >= 0);
  f.body.update(STEP_SECONDS, intent);
  const p = f.body.position;
  p.x = Math.max(-ARENA_HALF, Math.min(ARENA_HALF, p.x));
  p.z = Math.max(-ARENA_HALF, Math.min(ARENA_HALF, p.z));
  return thrown;
}

/**
 * Six decimals are close enough for places and speeds. Timers go unrounded: a dodge ends
 * on the step its timer reaches zero, and rounding can move that by a whole step.
 */
function fine(n: number): number {
  return round(n, 6);
}

export function readMotion(f: OnlineFighter): MotionState {
  const b = f.body;
  return {
    x: fine(b.position.x),
    z: fine(b.position.z),
    vx: fine(b.velocity.x),
    vz: fine(b.velocity.z),
    facing: fine(b.facing),
    rollTimer: b.rolling ? b.rollTimer : null,
    rollCd: b.rollCd,
    rollX: fine(b.rollDir.x),
    rollZ: fine(b.rollDir.z),
    charge: f.charge,
    cooldown: f.cooldown,
  };
}

export function writeMotion(f: OnlineFighter, m: MotionState): void {
  const b = f.body;
  b.position.set(m.x, 0, m.z);
  b.velocity.set(m.vx, 0, m.vz);
  b.facing = m.facing;
  b.rolling = m.rollTimer !== null;
  b.rollTimer = m.rollTimer ?? 0;
  b.rollCd = m.rollCd;
  b.rollDir.set(m.rollX, 0, m.rollZ);
  f.charge = m.charge;
  f.cooldown = m.cooldown;
}
