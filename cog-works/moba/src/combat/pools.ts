/** Health, mana and shields of one unit. Adapted from the arena's match/Combatant.ts. */
import type { UnitState } from './types';

type Pools = Pick<UnitState, 'hp' | 'mana' | 'shields' | 'stats'>;

export function isAlive(u: Pick<UnitState, 'hp'>): boolean {
  return u.hp > 0;
}

/** Returns the health removed. */
export function loseHp(u: Pools, amount: number): number {
  if (!(amount > 0) || u.hp <= 0) return 0;
  const before = u.hp;
  u.hp = Math.max(0, u.hp - amount);
  return before - u.hp;
}

/** Returns the health gained. The dead can't be healed, only revived. */
export function gainHp(u: Pools, amount: number): number {
  if (!(amount > 0) || u.hp <= 0) return 0;
  const before = u.hp;
  u.hp = Math.min(u.stats.maxHp, u.hp + amount);
  return u.hp - before;
}

/** Pay all of it or nothing. */
export function payMana(u: Pools, amount: number): boolean {
  if (!(amount >= 0)) return false;
  // Tolerance: regeneration adds up in small steps and may land just below the price.
  if (u.mana + 1e-6 < amount) return false;
  u.mana = Math.max(0, u.mana - amount);
  return true;
}

export function gainMana(u: Pools, amount: number): number {
  if (!(amount > 0)) return 0;
  const before = u.mana;
  u.mana = Math.min(u.stats.maxMana, u.mana + amount);
  return u.mana - before;
}

/** Shields that run out soonest are used first. Returns what they absorbed. */
export function absorb(u: Pools, amount: number): number {
  if (!(amount > 0) || u.shields.length === 0) return 0;
  const order = [...u.shields].sort((a, b) => {
    if (a.until === b.until) return 0;
    if (a.until === null) return 1;
    if (b.until === null) return -1;
    return a.until - b.until;
  });
  let left = amount;
  for (const s of order) {
    const used = Math.min(s.amount, left);
    s.amount -= used;
    left -= used;
  }
  u.shields = u.shields.filter((s) => s.amount > 1e-6);
  return amount - left;
}

export function shieldTotal(u: Pick<UnitState, 'shields'>): number {
  return u.shields.reduce((sum, s) => sum + s.amount, 0);
}
