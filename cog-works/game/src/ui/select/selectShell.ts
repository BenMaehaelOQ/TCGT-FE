/**
 * ARCH-015: one-shot char-select shell HTML + click/seed bindings.
 */
import { allClasses, type MageClass } from '../../ability/AbilityCatalog';
import { ELEMENT_GLOW, touchIcon } from '../touchIcons';
import { escapeAttr, escapeHtml, safeDef } from './selectHelpers';
import type { NavSide } from './selectNav';
import type { CharSelectState } from './types';

export interface ShellActions {
  /** Previous / next fighter for one side. */
  cycleModel(side: NavSide, delta: number): void;
  setQ(cls: MageClass): void;
  setE(cls: MageClass): void;
  setRivalQ(cls: MageClass): void;
  setRivalE(cls: MageClass): void;
  setMapSeed(raw: string, opts?: { silent?: boolean }): void;
  /** Load the fixed 100 m movement-test cube. */
  loadTrainingRoom(): void;
  /** Rival AI on/off (off = stationary practice dummy). */
  setCpuBrain(on: boolean): void;
  confirm(): void;
  /** Repaint selection state. */
  syncUi(): void;
}

export type SpellSlot = 'q' | 'e' | 'rivalQ' | 'rivalE';

const SLOT_TITLES: Record<SpellSlot, string> = {
  q: 'Your spell 1',
  e: 'Your spell 2',
  rivalQ: 'Rival spell 1',
  rivalE: 'Rival spell 2',
};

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
  /** Arrows either side of the preview; the keycap is the matching key. */
  const modelArrows = (side: NavSide) => {
    const [prev, next] = side === 'you' ? ['A', 'D'] : ['←', '→'];
    const who = side === 'you' ? 'Your' : 'Rival';
    const arrow = (delta: -1 | 1, key: string) =>
      `<button type="button" class="cs-model-arrow ${delta < 0 ? 'is-prev' : 'is-next'}" tabindex="-1" data-model-side="${side}" data-model-step="${delta}" aria-label="${who} ${delta < 0 ? 'previous' : 'next'} fighter">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="${delta < 0 ? 'M15 4l-8 8 8 8' : 'M9 4l8 8-8 8'}"/></svg>
        <kbd>${key}</kbd>
      </button>`;
    return arrow(-1, prev!) + arrow(1, next!);
  };

  /** Same medallion as the in-game spell button. */
  const classChip = (slot: string, cls: MageClass) => {
    const ability = safeDef(cls).ability;
    return `<button type="button" class="cs-med" tabindex="-1" data-slot="${slot}" data-class="${cls}" aria-pressed="false" style="--lo:${ELEMENT_GLOW[cls]}">
        ${touchIcon(cls)}
        <span class="tc-name">${ability}</span>
      </button>`;
  };

  /** Touch: numbered medallion showing the current pick; opens the picker. */
  const slotButtons = (q: SpellSlot, e: SpellSlot) =>
    `<div class="cs-slots">${[q, e]
      .map(
        (slot, i) =>
          `<button type="button" class="cs-med selected" data-open-slot="${slot}" aria-haspopup="dialog">
            <span class="cs-slot-num">${i + 1}</span>
            <span class="tc-name"></span>
          </button>`
      )
      .join('')}</div>`;

  const qRow = classes.map((c) => classChip('q', c)).join('');
  const eRow = classes.map((c) => classChip('e', c)).join('');
  const rivalQRow = classes.map((c) => classChip('rivalQ', c)).join('');
  const rivalERow = classes.map((c) => classChip('rivalE', c)).join('');

  return `
      <div class="char-select" id="char-select-card">
        <div class="cs-duel">
          <section class="cs-dossier cs-dossier-you" aria-label="Your loadout">
            <div class="cs-preview-stage" data-preview-host="you" data-nav-side="you" data-nav-field="fighter">
              ${DECK_TAG_HTML}
              ${modelArrows('you')}
              <div class="cs-preview-status">Summoning…</div>
            </div>
            <div class="cs-dossier-body">
              <p class="cs-nav-hint">WASD · W/S change row · A/D change pick</p>
              ${slotButtons('q', 'e')}
              <div class="cs-field" data-nav-side="you" data-nav-field="q">
                <div class="cs-field-head">
                  <span class="cs-field-title">Spell Q</span>
                  <span class="cs-field-value" data-you-q-val></span>
                </div>
                <div class="cs-meds">${qRow}</div>
              </div>
              <div class="cs-field" data-nav-side="you" data-nav-field="e">
                <div class="cs-field-head">
                  <span class="cs-field-title">Spell E</span>
                  <span class="cs-field-value" data-you-e-val></span>
                </div>
                <div class="cs-meds">${eRow}</div>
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
            <div class="cs-preview-stage" data-preview-host="rival" data-nav-side="rival" data-nav-field="fighter">
              ${DECK_TAG_HTML}
              ${modelArrows('rival')}
              <div class="cs-preview-status">Summoning…</div>
            </div>
            <div class="cs-dossier-body">
              <p class="cs-nav-hint cs-nav-hint-rival">Arrows · ↑/↓ change row · ←/→ change pick</p>
              ${slotButtons('rivalQ', 'rivalE')}
              <div class="cs-field" data-nav-side="rival" data-nav-field="q">
                <div class="cs-field-head">
                  <span class="cs-field-title">Spell Q</span>
                  <span class="cs-field-value" data-rival-q-val></span>
                </div>
                <div class="cs-meds">${rivalQRow}</div>
              </div>
              <div class="cs-field" data-nav-side="rival" data-nav-field="e">
                <div class="cs-field-head">
                  <span class="cs-field-title">Spell E</span>
                  <span class="cs-field-value" data-rival-e-val></span>
                </div>
                <div class="cs-meds">${rivalERow}</div>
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
        <dialog class="cs-spell-dialog" aria-labelledby="cs-spell-title">
          <div class="cs-spell-head">
            <h2 id="cs-spell-title"></h2>
            <button type="button" class="cs-spell-close" aria-label="Close">×</button>
          </div>
          <div class="cs-meds">${classes.map((c) => classChip('q', c)).join('')}</div>
        </dialog>
      </div>
    `;
}

export function bindShellEvents(
  root: HTMLElement,
  actions: ShellActions
): void {
  root.querySelectorAll('.cs-model-arrow, .cs-med').forEach((el) => {
    el.addEventListener('mousedown', (ev) => ev.preventDefault());
  });

  root.querySelectorAll<HTMLElement>('[data-model-step]').forEach((el) => {
    el.addEventListener('click', (ev) => {
      ev.stopPropagation();
      actions.cycleModel(
        el.dataset.modelSide as NavSide,
        Number(el.dataset.modelStep)
      );
    });
  });
  root.querySelectorAll('[data-class]').forEach((el) => {
    el.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const slot = (el as HTMLElement).dataset.slot as SpellSlot;
      const cls = (el as HTMLElement).dataset.class as MageClass;
      if (slot === 'q') actions.setQ(cls);
      else if (slot === 'e') actions.setE(cls);
      else if (slot === 'rivalQ') actions.setRivalQ(cls);
      else actions.setRivalE(cls);
    });
  });

  bindSpellDialog(root, actions);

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

/** One picker shared by all four slots; its medallions are re-aimed on open. */
function bindSpellDialog(root: HTMLElement, actions: ShellActions): void {
  const dialog = root.querySelector<HTMLDialogElement>('.cs-spell-dialog')!;
  const meds = dialog.querySelectorAll<HTMLElement>('.cs-med');

  root.querySelectorAll<HTMLElement>('[data-open-slot]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const slot = btn.dataset.openSlot as SpellSlot;
      meds.forEach((m) => {
        m.dataset.slot = slot;
      });
      dialog.querySelector('h2')!.textContent = SLOT_TITLES[slot];
      dialog.classList.toggle('is-rival', slot.startsWith('rival'));
      actions.syncUi();
      dialog.showModal();
    });
  });
  // The medallion's own handler has already applied the pick
  meds.forEach((m) => m.addEventListener('click', () => dialog.close()));
  dialog
    .querySelector('.cs-spell-close')!
    .addEventListener('click', () => dialog.close());
  // Only the backdrop targets the dialog itself (its content fills it)
  dialog.addEventListener('click', (ev) => {
    if (ev.target === dialog) dialog.close();
  });
}
