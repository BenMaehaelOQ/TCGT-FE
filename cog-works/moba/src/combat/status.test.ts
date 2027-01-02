import { describe, expect, it } from 'vitest';
import { addStatus, damageTakenMult, moveMult } from './status';
import type { Status } from './types';

const bag = (...list: Status[]) => {
  const u = { statuses: [] as Status[] };
  for (const s of list) addStatus(u, s);
  return u;
};

describe('status', () => {
  it('haste and slow multiply', () => {
    const u = bag(
      { id: 'haste', source: 1, strength: 1.2, until: 9 },
      { id: 'slow', source: 2, strength: 0.8, until: 9 }
    );
    expect(moveMult(u)).toBeCloseTo(0.96);
  });

  it('five slows or curses count as the strongest one', () => {
    const u = bag(
      ...[0.8, 0.5, 0.9].map(
        (strength, i): Status => ({ id: 'slow', source: i, strength, until: 9 })
      ),
      { id: 'curse', source: 1, strength: 1.3, until: 9 },
      { id: 'curse', source: 2, strength: 1.5, until: 9 }
    );
    expect(moveMult(u)).toBe(0.5);
    expect(damageTakenMult(u)).toBe(1.5);
  });

  it('the same effect refreshes and never gets shorter', () => {
    const slow = { id: 'slow', source: 1, strength: 0.5 } as const;
    const u = bag({ ...slow, until: 50 }, { ...slow, until: 20 });
    expect(u.statuses).toEqual([{ ...slow, until: 50 }]);
  });
});
