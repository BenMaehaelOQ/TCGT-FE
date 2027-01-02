/**
 * Starting numbers, taken from the arena game (data/feel.ts, combat/meleeResolve.ts,
 * summon/minionRoles.ts). They were tuned for 1v1, so expect to change them for 5v5.
 *
 * Creature damage is what an arena summon really does per hit, with its separate ×4
 * already included, so there is one number to tune.
 */
import type { UnitStats } from './types';

export const CHAMPION: UnitStats = {
  maxHp: 100,
  hpRegen: 0,
  maxMana: 35,
  manaRegen: 0.65,
  moveSpeed: 7.5,
  attackDamage: 5.5,
  attackRange: 3.2,
  attackCd: 0.55,
  engageRadius: 9,
  radius: 0,
  critChance: 0,
  critMult: 2,
  preferCreatures: false,
  preferWounded: false,
  antiClump: false,
};

const CREATURE: UnitStats = {
  ...CHAMPION,
  maxHp: 3,
  maxMana: 0,
  manaRegen: 0,
  moveSpeed: 3.4,
  attackDamage: 1.2,
  attackRange: 2.35,
  attackCd: 2.2,
  preferCreatures: true,
  antiClump: true,
};

export const CREATURES = {
  generic: CREATURE,
  zombie: {
    ...CREATURE,
    moveSpeed: 4.6,
    attackDamage: 1.32,
    attackRange: 2.75,
    attackCd: 1.15,
    engageRadius: 10.35,
    preferWounded: true,
  },
  swarm: {
    ...CREATURE,
    moveSpeed: 3.91,
    attackDamage: 1.02,
    attackRange: 2.115,
    attackCd: 1.87,
    engageRadius: 7.65,
  },
  bruiser: {
    ...CREATURE,
    moveSpeed: 2.72,
    attackDamage: 1.5,
    attackRange: 2.4675,
    attackCd: 2.75,
    antiClump: false,
  },
} satisfies Record<string, UnitStats>;
