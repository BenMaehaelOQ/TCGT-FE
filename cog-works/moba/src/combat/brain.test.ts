import { describe, expect, it } from 'vitest';
import { distance, pickTarget } from './brain';
import { createSimulation, type Simulation } from './Simulation';
import { place, run } from './testKit';
import type { UnitId, UnitStats } from './types';
import { CREATURES } from './unitStats';

const CREATURE = { kind: 'creature' } as const;

function picks(sim: Simulation, id: UnitId): UnitId | undefined {
  const u = sim.unit(id)!;
  return pickTarget(u, sim.state.units, u.stats.engageRadius)?.id;
}

function setup(stats: UnitStats = CREATURES.generic) {
  const sim = createSimulation({ seed: 1 });
  return { sim, me: place(sim, 'blue', 0, stats, CREATURE) };
}

describe('target choice', () => {
  it('takes the nearest foe, never an ally or the dead', () => {
    const { sim, me } = setup();
    place(sim, 'blue', 1, CREATURES.generic, CREATURE);
    const dead = place(sim, 'red', 2);
    sim.hit(me, dead, 999);
    place(sim, 'red', 6);
    const near = place(sim, 'red', 4);
    expect(picks(sim, me)).toBe(near);
  });

  it('ignores foes outside the engage radius', () => {
    const { sim, me } = setup();
    place(sim, 'red', 9.1);
    expect(picks(sim, me)).toBeUndefined();
  });

  it('creatures go for creatures, then structures, then champions', () => {
    const { sim, me } = setup();
    const champion = place(sim, 'red', 2);
    expect(picks(sim, me)).toBe(champion);
    const tower = place(sim, 'red', 4, {}, { kind: 'structure' });
    expect(picks(sim, me)).toBe(tower);
    const creature = place(sim, 'red', 6, {}, CREATURE);
    expect(picks(sim, me)).toBe(creature);
  });

  it('a zombie prefers the wounded', () => {
    const { sim, me } = setup(CREATURES.zombie);
    place(sim, 'red', 3);
    const hurt = place(sim, 'red', 5);
    sim.hit(me, hurt, 80);
    expect(picks(sim, me)).toBe(hurt);
  });

  it('avoids a foe that allies already crowd', () => {
    const { sim, me } = setup();
    place(sim, 'red', 4);
    const free = place(sim, 'red', -5);
    place(sim, 'blue', 4.5);
    expect(picks(sim, me)).toBe(free);
  });
});

describe('orders', () => {
  it('advances along its lane, fights on the way, then goes on', () => {
    const sim = createSimulation({ seed: 1 });
    const path = [{ x: 10, z: 0 }, { x: 10, z: 20 }];
    const me = place(sim, 'blue', 0, CREATURES.generic, { ...CREATURE, path });
    const foe = place(sim, 'red', 12, { maxHp: 3 }, CREATURE);
    const events = run(sim, 30 * 20);
    expect(events).toContainEqual(
      expect.objectContaining({ type: 'death', unit: foe, killer: me })
    );
    expect(distance(sim.unit(me)!, path[1]!)).toBeLessThan(0.01);
  });

  it('move walks at the set speed and ignores foes', () => {
    const sim = createSimulation({ seed: 1 });
    const me = place(sim, 'blue', 0, { attackDamage: 5 });
    const foe = place(sim, 'red', 3);
    sim.step([{ type: 'move', unit: me, x: 15, z: 0 }]);
    run(sim, 29);
    expect(sim.unit(me)!.x).toBeCloseTo(7.5, 6);
    expect(sim.unit(foe)!.hp).toBe(100);
    run(sim, 40);
    expect(sim.unit(me)).toMatchObject({ x: 15, order: { type: 'idle' } });
  });

  it('slow changes the speed, stun stops moving and attacking', () => {
    const sim = createSimulation({ seed: 1 });
    const me = place(sim, 'blue', 0, { attackDamage: 5 });
    sim.step([{ type: 'move', unit: me, x: 100, z: 0 }]);
    sim.setPosition(me, 0, 0);
    sim.applyStatus(null, me, 'slow', 1, 0.5);
    run(sim, 30);
    expect(sim.unit(me)!.x).toBeCloseTo(3.75, 6);

    const foe = place(sim, 'red', 5);
    sim.applyStatus(null, me, 'stun', 1);
    sim.step([{ type: 'attack', unit: me, target: foe }]);
    run(sim, 29);
    expect(sim.unit(foe)!.hp).toBe(100);
    sim.step();
    expect(sim.unit(foe)!.hp).toBe(95);
  });

  it('attacks at its own pace and never from outside its range', () => {
    const sim = createSimulation({ seed: 1 });
    const me = place(sim, 'blue', 0, { attackDamage: 5, attackCd: 0.5, attackRange: 3 });
    const foe = place(sim, 'red', 3.01);
    run(sim, 30);
    expect(sim.unit(foe)!.hp).toBe(100);
    sim.setPosition(foe, 3, 0);
    run(sim, 30);
    expect(sim.unit(foe)!.hp).toBe(90);
    expect(sim.unit(me)!.x).toBe(0);
  });

  it('reaches the edge of a large structure', () => {
    const sim = createSimulation({ seed: 1 });
    const tower = place(sim, 'red', 20, { radius: 3, moveSpeed: 0 }, { kind: 'structure' });
    const me = place(sim, 'blue', 0, { attackDamage: 5 });
    sim.step([{ type: 'attack', unit: me, target: tower }]);
    run(sim, 90);
    expect(sim.unit(tower)!.hp).toBeLessThan(100);
    expect(sim.unit(me)!.x).toBeLessThan(17);
  });

  it('ignores commands that make no sense', () => {
    const sim = createSimulation({ seed: 1 });
    const me = place(sim, 'blue', 0);
    const ally = place(sim, 'blue', 50);
    sim.step([
      { type: 'move', unit: me, x: NaN, z: 0 },
      { type: 'move', unit: 99, x: 1, z: 1 },
      { type: 'attack', unit: me, target: ally },
      { type: 'attack', unit: me, target: 99 },
      { type: 'advance', unit: me, path: [] },
    ]);
    expect(sim.unit(me)).toMatchObject({ x: 0, order: { type: 'idle' } });
  });

  it('asks the map where a move ends', () => {
    const sim = createSimulation({
      seed: 1,
      resolveMove: (_, x, z) => ({ x: Math.min(x, 2), z }),
    });
    const me = place(sim, 'blue', 0);
    sim.step([{ type: 'move', unit: me, x: 10, z: 0 }]);
    run(sim, 60);
    expect(sim.unit(me)!.x).toBe(2);
  });
});
