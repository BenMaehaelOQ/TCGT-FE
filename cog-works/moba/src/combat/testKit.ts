/** Shared helpers for the combat tests. */
import type { Simulation } from './Simulation';
import type { SimEvent, SpawnSpec, TeamId, UnitId, UnitStats } from './types';
import { CHAMPION } from './unitStats';

/** A champion that never attacks by itself, unless `stats` says so. */
export function place(
  sim: Simulation,
  team: TeamId,
  x: number,
  stats: Partial<UnitStats> = {},
  more: Partial<SpawnSpec> = {}
): UnitId {
  return sim.spawn({
    team,
    kind: 'champion',
    type: 'test',
    x,
    z: 0,
    ...more,
    stats: { ...CHAMPION, attackDamage: 0, ...stats },
  });
}

export function run(sim: Simulation, steps: number): SimEvent[] {
  const all: SimEvent[] = [];
  for (let i = 0; i < steps; i++) all.push(...sim.step());
  return all;
}
