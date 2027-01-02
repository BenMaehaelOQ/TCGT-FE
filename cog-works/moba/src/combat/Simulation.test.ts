import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  createSimulation,
  restoreSimulation,
  type Simulation,
} from './Simulation';
import { isAlive } from './pools';
import { place, run } from './testKit';
import type { SimEvent, SpawnSpec, TeamId } from './types';
import { CHAMPION, CREATURES } from './unitStats';

const other = (team: TeamId): TeamId => (team === 'blue' ? 'red' : 'blue');

/** Five champions a side walk at each other and use every kind of effect. */
function startFight(seed: number): Simulation {
  const sim = createSimulation({ seed });
  for (const team of ['blue', 'red'] as const) {
    const side = team === 'blue' ? -1 : 1;
    for (let i = 0; i < 5; i++) {
      sim.spawn({
        team,
        kind: 'champion',
        type: `hero${i}`,
        x: side * 20,
        z: (i - 2) * 4,
        stats: { ...CHAMPION, critChance: 0.2, moveSpeed: 6 + i * 0.5 },
        path: [{ x: -side * 20, z: (2 - i) * 4 }],
      });
    }
  }
  return sim;
}

function fightStep(sim: Simulation): SimEvent[] {
  const { tick, units } = sim.state;
  const caster = units[tick % 10]!;
  const foe = units[(tick * 7 + 3) % 10]!;
  if (tick % 20 === 0 && isAlive(caster) && sim.spendMana(caster.id, 5)) {
    sim.addShield(caster.id, 8, 3);
    if (foe.team !== caster.team) {
      sim.applyStatus(caster.id, foe.id, 'burn', 2, 3);
      sim.applyStatus(caster.id, foe.id, 'slow', 1, 0.6);
      sim.applyStatus(caster.id, foe.id, 'curse', 2, 1.3);
      sim.hit(caster.id, foe.id, 6);
    }
  }
  return sim.step();
}

function teamsLeft(sim: Simulation): TeamId[] {
  return [...new Set(sim.state.units.filter(isAlive).map((u) => u.team))];
}

function playOut(sim: Simulation) {
  const events: SimEvent[] = [];
  const hashes: number[] = [];
  while (teamsLeft(sim).length === 2 && sim.state.tick < 30 * 120) {
    events.push(...fightStep(sim));
    hashes.push(sim.hash());
  }
  return { events, hashes, winner: teamsLeft(sim), end: sim.hash() };
}

describe('ten-unit fight', () => {
  it('has a winner, and every step is the same in every run', () => {
    const first = playOut(startFight(7));
    expect(first.winner).toHaveLength(1);
    expect(first.events.filter((e) => e.type === 'death').length).toBeGreaterThanOrEqual(5);
    expect(playOut(startFight(7))).toEqual(first);
  });

  // Catches a difference between machines or Node versions, which comparing two runs here
  // can't. A deliberate change to the rules or numbers changes it: update it then.
  it('ends in the recorded state', () => {
    expect(playOut(startFight(7)).end).toBe(351252068);
  });

  it('another seed gives another fight', () => {
    expect(playOut(startFight(8)).end).not.toBe(playOut(startFight(7)).end);
  });

  it('continues identically from a snapshot sent as JSON', () => {
    const sim = startFight(7);
    for (let i = 0; i < 150; i++) fightStep(sim);
    const copy = restoreSimulation(JSON.parse(JSON.stringify(sim.snapshot())));
    expect(copy.hash()).toBe(sim.hash());
    expect(playOut(copy)).toEqual(playOut(sim));
  });
});

describe('fairness', () => {
  it('equal units kill each other in the same step', () => {
    const sim = createSimulation({ seed: 1 });
    const a = place(sim, 'blue', -1, { attackDamage: 10 });
    const b = place(sim, 'red', 1, { attackDamage: 10 });
    const deaths = run(sim, 400).filter((e) => e.type === 'death');
    expect(deaths.map((e) => [e.unit, e.killer])).toEqual([[b, a], [a, b]]);
    expect(deaths[0]!.tick).toBe(deaths[1]!.tick);
  });

  it('neither team gains from being listed first', () => {
    const play = (first: TeamId) => {
      const sim = createSimulation({ seed: 1 });
      const add = (team: TeamId, type: keyof typeof CREATURES, n: number) => {
        const side = team === first ? -1 : 1;
        for (let i = 0; i < n; i++) {
          const spec: SpawnSpec = {
            team,
            kind: 'creature',
            type,
            stats: CREATURES[type],
            x: side * 15,
            z: i * 3,
            path: [{ x: -side * 15, z: i * 3 }],
          };
          sim.spawn(spec);
        }
      };
      add(first, 'generic', 4);
      add(other(first), 'generic', 4);
      run(sim, 30 * 60);
      return sim.state.units.length;
    };
    // A mirrored wave wipes itself out, whoever is first.
    expect(play('blue')).toBe(0);
    expect(play('red')).toBe(0);
  });
});

describe('units', () => {
  it('ids are never reused; dead creatures go, dead champions stay', () => {
    const sim = createSimulation({ seed: 1 });
    const hero = place(sim, 'blue', 0);
    const creature = place(sim, 'red', 50, {}, { kind: 'creature' });
    sim.hit(hero, creature, 999);
    sim.hit(creature, hero, 999);
    sim.step();
    expect(sim.state.units.map((u) => u.id)).toEqual([hero]);
    expect(place(sim, 'red', 50)).toBe(creature + 1);
  });

  it('a dead champion does nothing until revived', () => {
    const sim = createSimulation({ seed: 1 });
    const a = place(sim, 'blue', 0);
    const b = place(sim, 'red', 50);
    expect(sim.revive(a, 0, 0)).toBe(false);
    sim.hit(b, a, 999);
    sim.step([{ type: 'move', unit: a, x: 9, z: 9 }]);
    expect(sim.spendMana(a, 1)).toBe(false);
    expect(sim.unit(a)).toMatchObject({ x: 0, z: 0, hp: 0 });
    expect(sim.revive(a, -5, 2)).toBe(true);
    expect(sim.unit(a)).toMatchObject({ x: -5, z: 2, hp: 100, mana: 35 });
  });

  it('can leave in the middle of a fight', () => {
    const sim = createSimulation({ seed: 1 });
    const a = place(sim, 'blue', 0, { attackDamage: 5 });
    const b = place(sim, 'red', 20);
    sim.step([{ type: 'attack', unit: a, target: b }]);
    sim.remove(b);
    sim.step();
    expect(sim.unit(b)).toBeUndefined();
    expect(sim.unit(a)!.order.type).toBe('idle');
  });

  it('mana comes back over time', () => {
    const sim = createSimulation({ seed: 1 });
    const a = place(sim, 'blue', 0);
    sim.spendMana(a, 10);
    run(sim, 60);
    expect(sim.unit(a)!.mana).toBeCloseTo(26.3, 6);
  });

  it('matches in one process do not share anything', () => {
    const alone = playOut(startFight(7)).end;
    const a = startFight(7);
    const b = startFight(9);
    for (let i = 0; i < 100; i++) {
      fightStep(a);
      fightStep(b);
    }
    expect(playOut(a).end).toBe(alone);
  });
});

describe('the core stays portable and repeatable', () => {
  const dir = fileURLToPath(new URL('.', import.meta.url));
  const files = readdirSync(dir).filter(
    (f) => f.endsWith('.ts') && !f.endsWith('.test.ts')
  );

  it.each(files)('%s', (file) => {
    const code = readFileSync(dir + file, 'utf8').replace(
      /\/\*[\s\S]*?\*\/|\/\/.*$/gm,
      ''
    );
    // Only its own folder: no three.js, no DOM code, no arena code.
    for (const [, from] of code.matchAll(/from\s+['"]([^'"]+)['"]/g)) {
      expect(from).toMatch(/^\.\/\w+$/);
    }
    // No clock or chance, and only maths that every browser rounds the same way.
    expect(code).not.toMatch(/\bDate\b|\bperformance\b|\bcrypto\b|\*\*/);
    for (const [, fn] of code.matchAll(/\bMath\.(\w+)/g)) {
      expect(['abs', 'ceil', 'floor', 'imul', 'max', 'min', 'round', 'sqrt']).toContain(fn);
    }
  });
});
