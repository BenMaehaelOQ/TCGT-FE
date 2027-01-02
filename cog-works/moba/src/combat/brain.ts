/**
 * What a unit does this step. Reads the match, changes nothing.
 * Target choice is adapted from the arena's summon/minionBrain.ts and summonPolicy.ts,
 * which knew one rival fighter; here every foe on the field is a candidate.
 */
import { isAlive } from './pools';
import { hasStatus } from './status';
import type { Order, UnitId, UnitKind, UnitState, Vec2 } from './types';

export interface Intent {
  order: Order;
  target: UnitId | null;
  /** Walk towards this point, stopping `stop` metres short. */
  walk: (Vec2 & { stop: number }) | null;
  /** In range; the attack lands if its cooldown is over. */
  strike: UnitId | null;
}

/** Walk in to this share of the attack range, so a small step back doesn't break contact. */
const CLOSE_IN = 0.8;
const WAYPOINT_RADIUS = 1;
/** Allies this close to a foe count as crowding it. */
const CROWD_RADIUS = 2.6;

const CREATURE_TIERS: Record<UnitKind, number> = {
  creature: 0,
  structure: 1,
  champion: 2,
};

/** Math.hypot may differ between browsers; Math.sqrt may not. */
export function distance(a: Vec2, b: Vec2): number {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  return Math.sqrt(dx * dx + dz * dz);
}

/** Distance from a unit to the edge of its target. */
export function gap(from: Vec2, to: UnitState): number {
  return Math.max(0, distance(from, to) - to.stats.radius);
}

export function decide(
  u: Readonly<UnitState>,
  units: readonly UnitState[]
): Intent {
  const keep: Intent = { order: u.order, target: null, walk: null, strike: null };
  if (!isAlive(u)) return keep;
  if (hasStatus(u, 'stun')) return { ...keep, target: u.target };

  switch (u.order.type) {
    case 'move': {
      const goal = { x: u.order.x, z: u.order.z };
      if (distance(u, goal) < 1e-6) return { ...keep, order: { type: 'idle' } };
      return { ...keep, walk: { ...goal, stop: 0 } };
    }
    case 'attack': {
      const id = u.order.target;
      const foe = units.find((f) => f.id === id);
      if (!foe || !isAlive(foe)) return { ...keep, order: { type: 'idle' } };
      return engage(u, foe, keep);
    }
    case 'idle': {
      const foe = pickTarget(u, units, u.stats.attackRange);
      if (!foe) return keep;
      return { ...engage(u, foe, keep), walk: null };
    }
    case 'advance': {
      const foe = pickTarget(u, units, u.stats.engageRadius);
      if (foe) return engage(u, foe, keep);
      const { path } = u.order;
      let { next } = u.order;
      while (
        next < path.length - 1 &&
        distance(u, path[next]!) <= WAYPOINT_RADIUS
      ) {
        next += 1;
      }
      const goal = path[next];
      return {
        ...keep,
        order: next === u.order.next ? u.order : { ...u.order, next },
        walk: goal ? { x: goal.x, z: goal.z, stop: 0 } : null,
      };
    }
  }
}

function engage(u: UnitState, foe: UnitState, base: Intent): Intent {
  const range = u.stats.attackRange;
  return {
    ...base,
    target: foe.id,
    walk: { x: foe.x, z: foe.z, stop: range * CLOSE_IN + foe.stats.radius },
    strike:
      u.stats.attackDamage > 0 && gap(u, foe) <= range ? foe.id : null,
  };
}

/** Best foe within reach, or null. A unit that can't attack never picks one. */
export function pickTarget(
  u: Readonly<UnitState>,
  units: readonly UnitState[],
  reach: number
): UnitState | null {
  const { stats } = u;
  if (!(stats.attackDamage > 0)) return null;

  const tier = (f: UnitState) =>
    stats.preferCreatures ? CREATURE_TIERS[f.kind] : 0;
  const near = units.filter(
    (f) => f.team !== u.team && isAlive(f) && gap(u, f) <= reach
  );
  const top = Math.min(...near.map(tier));
  const foes = near.filter((f) => tier(f) === top);

  // Stay on the current foe. Otherwise two crowding allies swap targets forever.
  const current = foes.find((f) => f.id === u.target);
  if (current) return current;

  let best: UnitState | null = null;
  let bestScore = Infinity;
  for (const f of foes) {
    const crowd = stats.antiClump ? crowdAround(f, u, units) : 0;
    const d = gap(u, f);
    const score = stats.preferWounded
      ? (f.hp / f.stats.maxHp) * 10 + crowd * 2.5 + d * 0.05
      : d + crowd * 3;
    if (score < bestScore - 1e-9) {
      best = f;
      bestScore = score;
    }
  }
  return best;
}

function crowdAround(
  foe: UnitState,
  self: UnitState,
  units: readonly UnitState[]
): number {
  let n = 0;
  for (const a of units) {
    if (a.id === self.id || a.team !== self.team || !isAlive(a)) continue;
    if (distance(a, foe) <= CROWD_RADIUS) n += 1;
  }
  return n;
}
