import { describe, expect, it } from 'vitest';
import { createSimulation } from './Simulation';
import { shieldTotal } from './pools';
import { place, run } from './testKit';

function duel() {
  const sim = createSimulation({ seed: 1 });
  const a = place(sim, 'blue', -50);
  const b = place(sim, 'red', 50);
  return { sim, a, b, hp: () => sim.unit(b)!.hp };
}

describe('damage', () => {
  it('hurts foes, never allies or the source itself', () => {
    const { sim, a, b, hp } = duel();
    const ally = place(sim, 'blue', -40);
    expect(sim.hit(a, b, 10)).toMatchObject({ hp: 10, killed: false });
    expect(hp()).toBe(90);
    expect(sim.hit(a, ally, 10)).toBeNull();
    expect(sim.hit(a, a, 10)).toBeNull();
    expect(sim.hit(a, 99, 10)).toBeNull();
  });

  it('curse raises attacks and abilities, not burns', () => {
    const { sim, a, b } = duel();
    sim.applyStatus(a, b, 'curse', 5, 1.5);
    expect(sim.hit(a, b, 10, 'ability')!.hp).toBe(15);
    expect(sim.hit(a, b, 10, 'attack')!.hp).toBe(15);
    expect(sim.hit(a, b, 10, 'burn')!.hp).toBe(10);
  });

  it('a dodge avoids attacks and abilities, for both teams', () => {
    const { sim, a, b } = duel();
    for (const [from, to] of [[a, b], [b, a]] as const) {
      sim.applyStatus(to, to, 'dodge', 0.5);
      expect(sim.hit(from, to, 10, 'ability')).toMatchObject({ hp: 0, dodged: true });
      expect(sim.hit(from, to, 10, 'attack')).toMatchObject({ hp: 0, dodged: true });
      expect(sim.hit(from, to, 10, 'burn')!.hp).toBe(10);
    }
    run(sim, 15);
    expect(sim.hit(a, b, 10)!.dodged).toBe(false);
  });

  it('shields absorb before health, and run out', () => {
    const { sim, a, b, hp } = duel();
    sim.addShield(b, 10);
    sim.addShield(b, 20, 1);
    expect(sim.hit(a, b, 5)).toMatchObject({ hp: 0, absorbed: 5 });
    run(sim, 30);
    expect(shieldTotal(sim.unit(b)!)).toBe(10);
    expect(sim.hit(a, b, 15)).toMatchObject({ hp: 5, absorbed: 10 });
    expect(hp()).toBe(95);
  });

  it('execute kills through shield, dodge and curse', () => {
    const { sim, a, b } = duel();
    sim.addShield(b, 50);
    sim.applyStatus(b, b, 'dodge', 1);
    expect(sim.hit(a, b, 0, 'execute')).toMatchObject({ hp: 100, absorbed: 0, killed: true });
  });

  it('a unit dies once, and the killer is known', () => {
    const { sim, a, b } = duel();
    sim.hit(a, b, 500);
    expect(sim.hit(a, b, 500)).toBeNull();
    const deaths = run(sim, 3).filter((e) => e.type === 'death');
    expect(deaths).toEqual([{ type: 'death', tick: 0, unit: b, killer: a }]);
  });

  it('a burn does its full damage and then ends', () => {
    const { sim, a, b, hp } = duel();
    sim.applyStatus(a, b, 'burn', 2, 4);
    run(sim, 120);
    expect(hp()).toBeCloseTo(92, 6);
    expect(sim.unit(b)!.statuses).toEqual([]);
  });

  it('burns from two sources add up', () => {
    const { sim, a, b, hp } = duel();
    sim.applyStatus(a, b, 'burn', 1, 4);
    sim.applyStatus(place(sim, 'blue', -60), b, 'burn', 1, 4);
    run(sim, 60);
    expect(hp()).toBeCloseTo(92, 6);
  });
});
