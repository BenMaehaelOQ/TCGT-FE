import type { MageClass } from '../ability/AbilityCatalog';

/** Engraved line symbols for the touch buttons (24×24, drawn in currentColor). */
const PATHS = {
  water:
    '<path d="M12 3c4 5 6.5 8 6.5 11.5a6.5 6.5 0 0 1-13 0C5.5 11 8 8 12 3z"/><path d="M9 15a3 3 0 0 0 3 3"/>',
  fire: '<path d="M12.5 2.5c.5 4 5.5 6 5.5 11.5a6 6 0 0 1-12 0c0-2.5 1.3-4 2.5-5.3.2 1.8.8 2.8 1.8 3.2-.3-3.5.4-6.5 2.2-9.4z"/><path d="M12 20c-1.5-1-2-3 0-5 2 2 1.5 4 0 5z"/>',
  electric:
    '<path d="M7 13.5a4 4 0 0 1 .3-8 5 5 0 0 1 9.5.8 3.6 3.6 0 0 1 .2 7.2"/><path d="M13 9.5l-3.5 5.5h4.5L11 21"/>',
  air: '<path d="M4 5h16M6 9h12.5M8.5 13h8M10.5 17h4.5M12 21h1.5"/>',
  death:
    '<path d="M6.5 20v-10a5.5 5.5 0 0 1 11 0v10"/><path d="M4 20h16M12 8.5v7M9.5 11h5"/>',
  void: '<path d="M12 12a2 2 0 0 1 2 2 3.5 3.5 0 0 1-7-.5A5.5 5.5 0 0 1 17.5 12 8 8 0 0 1 12 20.5"/><path d="M12 12a2 2 0 0 1-2-2 3.5 3.5 0 0 1 7 .5A5.5 5.5 0 0 1 6.5 12 8 8 0 0 1 12 3.5"/>',
  ward: '<path d="M12 3l7 2.5v6c0 4.5-3 7.8-7 9.5-4-1.7-7-5-7-9.5v-6z"/><path d="M12 7v9M8.5 11h7"/>',
  melee:
    '<path d="M20 4h-4L8 12.5l3.5 3.5L20 8z"/><path d="M6 12l6 6M8.5 15.5l-4.5 4.5"/>',
  jump: '<path d="M6 12l6-6 6 6M6 18.5l6-6 6 6"/>',
  look: '<path d="M12 4.5v15M4.5 12h15"/><path d="M9.5 6.5L12 4l2.5 2.5M9.5 17.5L12 20l2.5-2.5M6.5 9.5L4 12l2.5 2.5M17.5 9.5L20 12l-2.5 2.5"/>',
  crouch: '<path d="M6 5.5l6 6 6-6M6 12l6 6 6-6M5 21h14"/>',
  dodge: '<path d="M10 6h8M4 12h9M10 18h8"/><path d="M15 7.5l4.5 4.5-4.5 4.5"/>',
} satisfies Record<
  MageClass | 'ward' | 'melee' | 'jump' | 'crouch' | 'dodge' | 'look',
  string
>;

/** Rim glow per element — brighter than the class colours, which vanish on the dark disc. */
export const ELEMENT_GLOW: Record<MageClass, string> = {
  water: '#3fd6e8',
  fire: '#ff7a3c',
  electric: '#ffe14d',
  air: '#d5def0',
  death: '#8fdc8a',
  void: '#b48cff',
};

export function touchIcon(id: keyof typeof PATHS): string {
  return `<svg class="tc-icon" viewBox="0 0 24 24" aria-hidden="true">${PATHS[id]}</svg>`;
}
