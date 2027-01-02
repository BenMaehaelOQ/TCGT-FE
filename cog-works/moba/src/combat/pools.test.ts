import { describe, expect, it } from 'vitest';
import { absorb, gainHp, gainMana, loseHp, payMana, shieldTotal } from './pools';
import type { Shield } from './types';
import { CHAMPION } from './unitStats';

function pools(shields: Shield[] = []) {
  return { hp: 100, mana: 10, shields, stats: { ...CHAMPION, maxMana: 10 } };
}

describe('pools', () => {
  it('health stops at zero and at the maximum', () => {
    const u = pools();
    expect(loseHp(u, 40)).toBe(40);
    expect(gainHp(u, 15)).toBe(15);
    expect(gainHp(u, 500)).toBe(25);
    expect(loseHp(u, 500)).toBe(100);
    expect(u.hp).toBe(0);
  });

  it('healing does not wake the dead', () => {
    const u = pools();
    loseHp(u, 100);
    expect(gainHp(u, 50)).toBe(0);
    expect(u.hp).toBe(0);
  });

  it('mana is paid in full or not at all', () => {
    const u = pools();
    u.mana = 3;
    expect(payMana(u, 5)).toBe(false);
    expect(u.mana).toBe(3);
    expect(payMana(u, 3)).toBe(true);
    expect(u.mana).toBe(0);
    expect(gainMana(u, 50)).toBe(10);
  });

  it('mana is not created by a negative or broken price', () => {
    const u = pools();
    expect(payMana(u, -5)).toBe(false);
    expect(payMana(u, NaN)).toBe(false);
    expect(u.mana).toBe(10);
  });

  it('a shield takes what it can and keeps the rest', () => {
    const u = pools([{ amount: 10, until: null }]);
    expect(absorb(u, 4)).toBe(4);
    expect(shieldTotal(u)).toBe(6);
    expect(absorb(u, 20)).toBe(6);
    expect(u.shields).toEqual([]);
  });

  it('uses the shield that runs out first', () => {
    const u = pools([
      { amount: 5, until: null },
      { amount: 5, until: 90 },
      { amount: 5, until: 30 },
    ]);
    absorb(u, 7);
    expect(u.shields).toEqual([
      { amount: 5, until: null },
      { amount: 3, until: 90 },
    ]);
  });
});
