/** Timed effects on one unit. Adapted from the arena's combat/StatusBag.ts. */
import type { Status, StatusId, UnitState } from './types';

type WithStatuses = Pick<UnitState, 'statuses'>;

/**
 * The same effect from the same source refreshes: the longer time stays.
 * Anything else is kept beside it, so a short strong effect can't borrow the
 * duration of a long weak one.
 */
export function addStatus(u: WithStatuses, add: Status): void {
  const same = u.statuses.find(
    (s) =>
      s.id === add.id && s.source === add.source && s.strength === add.strength
  );
  if (same) same.until = Math.max(same.until, add.until);
  else u.statuses.push({ ...add });
}

export function hasStatus(u: WithStatuses, id: StatusId): boolean {
  return u.statuses.some((s) => s.id === id);
}

/** Strongest haste times strongest slow. 1 is normal speed. */
export function moveMult(u: WithStatuses): number {
  let haste = 1;
  let slow = 1;
  for (const s of u.statuses) {
    if (s.id === 'haste') haste = Math.max(haste, s.strength);
    else if (s.id === 'slow') slow = Math.min(slow, s.strength);
  }
  return haste * Math.max(0, slow);
}

/** Strongest curse, never below 1. */
export function damageTakenMult(u: WithStatuses): number {
  let m = 1;
  for (const s of u.statuses) {
    if (s.id === 'curse') m = Math.max(m, s.strength);
  }
  return m;
}
