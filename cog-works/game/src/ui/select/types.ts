/**
 * ARCH-015: single CharSelect state type (was duplicated in CharSelect + matchEnter).
 */
import type { MageClass } from '../../ability/AbilityCatalog';
import type { FighterSlug } from '../../model/fighterRegistry';

export interface CharSelectState {
  model: FighterSlug;
  qClass: MageClass;
  eClass: MageClass;
  /** Rival fighter mesh. */
  rivalModel: FighterSlug;
  /** Rival Q / E loadout (mirrors player dual class). */
  rivalQClass: MageClass;
  rivalEClass: MageClass;
  /** Free-text map seed (numeric or phrase). */
  mapSeed: string;
  /**
   * When true, rival runs the combat AI (chase / cast / melee).
   * When false, rival idles as a stationary practice target.
   */
  cpuBrain: boolean;
}

export interface CharSelectResult extends CharSelectState {
  confirmed: boolean;
}

/** Loadout rows navigated by WASD (you) / arrows (rival). */
export type NavField = 'fighter' | 'q' | 'e';

export const NAV_FIELDS: readonly NavField[] = [
  'fighter',
  'q',
  'e',
];

export function defaultCharSelectState(): CharSelectState {
  return {
    model: 'pepe',
    qClass: 'water',
    eClass: 'fire',
    rivalModel: 'mumu',
    rivalQClass: 'fire',
    rivalEClass: 'electric',
    mapSeed: String((Date.now() ^ 0x9e3779b9) >>> 0),
    cpuBrain: true,
  };
}
