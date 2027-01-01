/**
 * ARCH-015: one-shot char-select shell HTML + click/seed bindings.
 */
import { allClasses, type MageClass } from '../../ability/AbilityCatalog';
import {
  FIGHTER_ORDER,
  fighterLabel,
  type FighterSlug,
} from '../../model/fighterRegistry';
import { escapeAttr, escapeHtml, safeDef } from './selectHelpers';
import type { CharSelectState } from './types';

export interface ShellActions {
  setModel(slug: FighterSlug): void;
  setQ(cls: MageClass): void;
  setE(cls: MageClass): void;
  setRivalModel(slug: FighterSlug): void;
  setRivalQ(cls: MageClass): void;
  setRivalE(cls: MageClass): void;
  setMapSeed(raw: string, opts?: { silent?: boolean }): void;
  /** Load the fixed 100 m movement-test cube. */
  loadTrainingRoom(): void;
  /** Rival AI on/off (off = stationary practice dummy). */
  setCpuBrain(on: boolean): void;
  confirm(): void;
}

/** Placeholder tag floating over the preview until decks can be picked. */
const DECK_TAG_HTML = `<div class="cs-deck-tag" role="img" aria-label="Deck: coming soon">
                <span class="cs-deck-card cs-deck-card-back"></span>
                <span class="cs-deck-card cs-deck-card-mid"></span>
                <span class="cs-deck-card cs-deck-card-front"></span>
                <span class="cs-deck-ribbon">Deck<span class="cs-deck-dot"> · </span>Coming soon</span>
              </div>`;

export function buildShellHtml(
  state: CharSelectState,
  ready: boolean,
  bootNote: string
): string {
  const classes = allClasses();
  const fighterTab = (owner: 'you' | 'rival', slug: FighterSlug) => {
    const label = fighterLabel(slug);
    const attr =
      owner === 'you' ? `data-model="${slug}"` : `data-rival-model="${slug}"`;
    return `<button type="button" class="cs-tab" tabindex="-1" ${attr} title="${label}">
        <span class="cs-tab-name">${label}</span>
      </button>`;
  };
  const modelBtns = FIGHTER_ORDER.map((s) => fighterTab('you', s)).join('');
  const rivalModelBtns = FIGHTER_ORDER.map((s) =>
    fighterTab('rival', s)
  ).join('');

  const classChip = (slot: string, cls: MageClass) => {
    const def = safeDef(cls);
    const color = `#${Number(def.color).toString(16).padStart(6, '0')}`;
    const short = String(def.name).replace(' Mage', '');
    return `<button type="button" class="cs-chip" tabindex="-1" data-slot="${slot}" data-class="${cls}" style="--chip:${color}">
        <span class="cs-chip-swatch" aria-hidden="true"></span>
        <span class="cs-chip-text">${short}</span>
      </button>`;
  };

  const qRow = classes.map((c) => classChip('q', c)).join('');
  const eRow = classes.map((c) => classChip('e', c)).join('');
  const rivalQRow = classes.map((c) => classChip('rivalQ', c)).join('');
  const rivalERow = classes.map((c) => classChip('rivalE', c)).join('');

  return `
      <div class="char-select" id="char-select-card">
        <div class="cs-duel">
          <section class="cs-dossier cs-dossier-you" aria-label="Your loadout">
            <div class="cs-preview-stage" data-preview-host="you">
              ${DECK_TAG_HTML}
              <div class="cs-preview-status">Summoning…</div>
            </div>
            <div class="cs-dossier-body">
              <p class="cs-nav-hint">WASD · W/S change row · A/D change pick</p>
              <div class="cs-field cs-field-fighter" data-nav-side="you" data-nav-field="fighter">
                <div class="cs-field-head"><span class="cs-field-title">Fighter</span></div>
                <div class="cs-tabs">${modelBtns}</div>
              </div>
              <div class="cs-field" data-nav-side="you" data-nav-field="q">
                <div class="cs-field-head">
                  <span class="cs-field-title">Spell Q</span>
                  <span class="cs-field-value" data-you-q-val></span>
                </div>
                <div class="cs-row">${qRow}</div>
              </div>
              <div class="cs-field" data-nav-side="you" data-nav-field="e">
                <div class="cs-field-head">
                  <span class="cs-field-title">Spell E</span>
                  <span class="cs-field-value" data-you-e-val></span>
                </div>
                <div class="cs-row">${eRow}</div>
              </div>
            </div>
          </section>

          <aside class="cs-chart" aria-label="Arena chart">
            <div class="cs-chart-head">
              <span class="cs-chart-mark">Chart</span>
              <span class="cs-chart-vs">VS</span>
            </div>
            <div class="cs-chart-floors is-hidden" data-chart-floors role="tablist" aria-label="Floor preview"></div>
            <div class="cs-chart-map-wrap">
              <canvas class="cs-chart-map" data-map-canvas width="200" height="160"></canvas>
            </div>
            <p class="cs-chart-floor-status is-hidden" data-chart-floor-status></p>
            <div class="cs-chart-legend" aria-hidden="true">
              <span class="cs-leg cs-leg-you">You</span>
              <span class="cs-leg cs-leg-rival">Rival</span>
              <span class="cs-leg cs-leg-water">Water</span>
              <span class="cs-leg cs-leg-fire">Fire</span>
            </div>
            <label class="cs-chart-seed">
              <span class="cs-chart-seed-label">Seed</span>
              <input
                type="text"
                class="cs-chart-seed-input"
                data-map-seed
                value="${escapeAttr(state.mapSeed)}"
                spellcheck="false"
                autocomplete="off"
                enterkeyhint="done"
              />
              <button type="button" class="cs-chart-reroll" data-map-reroll title="New seed">
                Reroll
              </button>
            </label>
            <button
              type="button"
              class="cs-chart-training"
              data-map-training
              title="100 m cube with stepped walls for movement testing"
            >
              Training Room
            </button>
            <button
              type="button"
              class="cs-chart-cpu${state.cpuBrain ? ' is-active' : ''}"
              data-cpu-brain
              aria-pressed="${state.cpuBrain ? 'true' : 'false'}"
              title="${state.cpuBrain
                ? 'Rival AI on — fights back'
                : 'Rival AI off — stationary practice target'}"
            >
              <span class="cs-chart-cpu-label">CPU Brain</span>
              <span class="cs-chart-cpu-state" data-cpu-brain-state>${state.cpuBrain ? 'On' : 'Off'}</span>
            </button>
            <p class="cs-chart-hint">Numeric or any phrase · chart updates live</p>
          </aside>

          <section class="cs-dossier cs-dossier-rival" aria-label="Rival loadout">
            <div class="cs-preview-stage" data-preview-host="rival">
              ${DECK_TAG_HTML}
              <div class="cs-preview-status">Summoning…</div>
            </div>
            <div class="cs-dossier-body">
              <p class="cs-nav-hint cs-nav-hint-rival">Arrows · ↑/↓ change row · ←/→ change pick</p>
              <div class="cs-field cs-field-fighter" data-nav-side="rival" data-nav-field="fighter">
                <div class="cs-field-head"><span class="cs-field-title">Fighter</span></div>
                <div class="cs-tabs">${rivalModelBtns}</div>
              </div>
              <div class="cs-field" data-nav-side="rival" data-nav-field="q">
                <div class="cs-field-head">
                  <span class="cs-field-title">Spell Q</span>
                  <span class="cs-field-value" data-rival-q-val></span>
                </div>
                <div class="cs-row">${rivalQRow}</div>
              </div>
              <div class="cs-field" data-nav-side="rival" data-nav-field="e">
                <div class="cs-field-head">
                  <span class="cs-field-title">Spell E</span>
                  <span class="cs-field-value" data-rival-e-val></span>
                </div>
                <div class="cs-row">${rivalERow}</div>
              </div>
            </div>
          </section>
        </div>

        <footer class="cs-seal-bar">
          <button type="button" class="cs-enter" id="cs-enter" ${ready ? '' : 'disabled'}>
            <span class="cs-enter-main">${ready ? 'Step into the circle' : 'Gathering the table…'}</span>
            <span class="cs-enter-sub">${ready ? 'Space or Enter' : 'Data loading'}</span>
          </button>
          <p id="boot-progress" class="boot-progress cs-boot">${escapeHtml(bootNote)}</p>
        </footer>
      </div>
    `;
}

export function bindShellEvents(
  root: HTMLElement,
  actions: ShellActions
): void {
  root.querySelectorAll('.cs-tab, .cs-chip').forEach((el) => {
    el.addEventListener('mousedown', (ev) => ev.preventDefault());
  });

  root.querySelectorAll('[data-model]').forEach((el) => {
    el.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const slug = (el as HTMLElement).dataset.model as FighterSlug;
      if (slug) actions.setModel(slug);
    });
  });
  root.querySelectorAll('[data-rival-model]').forEach((el) => {
    el.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const slug = (el as HTMLElement).dataset.rivalModel as FighterSlug;
      if (slug) actions.setRivalModel(slug);
    });
  });
  root.querySelectorAll('[data-class]').forEach((el) => {
    el.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const slot = (el as HTMLElement).dataset.slot as
        | 'q'
        | 'e'
        | 'rivalQ'
        | 'rivalE';
      const cls = (el as HTMLElement).dataset.class as MageClass;
      if (slot === 'q') actions.setQ(cls);
      else if (slot === 'e') actions.setE(cls);
      else if (slot === 'rivalQ') actions.setRivalQ(cls);
      else actions.setRivalE(cls);
    });
  });

  root.querySelector('#cs-enter')?.addEventListener('click', (ev) => {
    ev.stopPropagation();
    actions.confirm();
  });
  root.querySelector('#char-select-card')?.addEventListener('click', (ev) => {
    ev.stopPropagation();
  });

  const seedInput = root.querySelector(
    '[data-map-seed]'
  ) as HTMLInputElement | null;
  seedInput?.addEventListener('input', (ev) => {
    ev.stopPropagation();
    actions.setMapSeed((ev.target as HTMLInputElement).value, { silent: true });
  });
  seedInput?.addEventListener('keydown', (ev) => {
    ev.stopPropagation();
    if (ev.key === 'Enter') {
      ev.preventDefault();
      (ev.target as HTMLInputElement).blur();
    }
  });
  root.querySelector('[data-map-reroll]')?.addEventListener('click', (ev) => {
    ev.stopPropagation();
    actions.setMapSeed(String((Math.random() * 0xffffffff) >>> 0), {
      silent: true,
    });
  });
  root.querySelector('[data-map-training]')?.addEventListener('click', (ev) => {
    ev.stopPropagation();
    actions.loadTrainingRoom();
  });
  root.querySelector('[data-cpu-brain]')?.addEventListener('click', (ev) => {
    ev.stopPropagation();
    const btn = ev.currentTarget as HTMLElement;
    const next = btn.getAttribute('aria-pressed') !== 'true';
    actions.setCpuBrain(next);
  });
}
