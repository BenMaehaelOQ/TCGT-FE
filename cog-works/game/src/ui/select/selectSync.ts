/**
 * ARCH-015: incremental char-select DOM patches (no full-shell rebuild).
 */
import type { MageClass } from '../../ability/AbilityCatalog';
import type { FighterSlug } from '../../model/fighterRegistry';
import { FighterPreview } from '../FighterPreview';
import { paintChart, syncSeedField, type ChartPaintState } from './selectChart';
import { ELEMENT_GLOW } from '../touchIcons';
import { safeDef, setText } from './selectHelpers';
import type { SpellSlot } from './selectShell';
import type { CharSelectState, NavField } from './types';

export interface SyncFocus {
  youField: NavField;
  rivalField: NavField;
}

export interface PreviewCache {
  lastYouModel: FighterSlug | null;
  lastRivalModel: FighterSlug | null;
  youPreview: FighterPreview;
  rivalPreview: FighterPreview;
}

export function patchEnterSeal(
  root: HTMLElement,
  ready: boolean,
  bootNote: string
): void {
  const btn = root.querySelector('#cs-enter') as HTMLButtonElement | null;
  if (btn) {
    btn.disabled = !ready;
    const main = btn.querySelector('.cs-enter-main');
    const sub = btn.querySelector('.cs-enter-sub');
    if (main) {
      main.textContent = ready
        ? 'Step into the circle'
        : 'Gathering the table…';
    }
    if (sub) {
      sub.textContent = ready ? 'Space or Enter' : 'Data loading';
    }
  }
  const prog = root.querySelector('#boot-progress');
  if (prog) prog.textContent = bootNote;
}

/**
 * Patch selection / focus / labels without wiping the shell.
 */
export function syncSelectUi(opts: {
  root: HTMLElement;
  state: CharSelectState;
  focus: SyncFocus;
  ready: boolean;
  bootNote: string;
  chart: ChartPaintState;
  previews: PreviewCache;
}): void {
  const { root, state, focus, chart, previews } = opts;

  // Nav focus rings (fields)
  root.querySelectorAll('[data-nav-side][data-nav-field]').forEach((el) => {
    const side = (el as HTMLElement).dataset.navSide as 'you' | 'rival';
    const field = (el as HTMLElement).dataset.navField as NavField;
    const on =
      side === 'you' ? focus.youField === field : focus.rivalField === field;
    el.classList.toggle('cs-field-nav-focus', on);
  });

  // Spell medallions
  const picks: Record<SpellSlot, MageClass> = {
    q: state.qClass,
    e: state.eClass,
    rivalQ: state.rivalQClass,
    rivalE: state.rivalEClass,
  };
  root.querySelectorAll<HTMLElement>('[data-open-slot]').forEach((el) => {
    const cls = picks[el.dataset.openSlot as SpellSlot];
    el.style.setProperty('--lo', ELEMENT_GLOW[cls]);
    el.querySelector('.tc-name')!.textContent = safeDef(cls).ability;
  });
  root.querySelectorAll('[data-slot][data-class]').forEach((el) => {
    const slot = (el as HTMLElement).dataset.slot as SpellSlot;
    const cls = (el as HTMLElement).dataset.class as MageClass;
    const on = cls === picks[slot];
    el.classList.toggle('selected', on);
    el.setAttribute('aria-pressed', String(on));
    el.querySelector('.tc-name')!.textContent = safeDef(cls).ability;
  });

  // Labels
  const qDef = safeDef(state.qClass);
  const eDef = safeDef(state.eClass);
  const rQ = safeDef(state.rivalQClass);
  const rE = safeDef(state.rivalEClass);

  setText(root, '[data-you-q-val]', qDef.ability);
  setText(root, '[data-you-e-val]', eDef.ability);
  setText(root, '[data-rival-q-val]', rQ.ability);
  setText(root, '[data-rival-e-val]', rE.ability);
  patchEnterSeal(root, opts.ready, opts.bootNote);
  syncSeedField(root, state.mapSeed);

  // Previews only when fighter changes (not every class tick)
  if (state.model !== previews.lastYouModel) {
    previews.lastYouModel = state.model;
    void previews.youPreview.show(state.model);
  }
  if (state.rivalModel !== previews.lastRivalModel) {
    previews.lastRivalModel = state.rivalModel;
    void previews.rivalPreview.show(state.rivalModel);
  }

  // Chart only when seed changes (silent path paints itself)
  if (state.mapSeed !== chart.lastSeedPainted) {
    chart.lastSeedPainted = state.mapSeed;
    paintChart(root, chart);
  }
}

export function mountPreviews(
  root: HTMLElement,
  youPreview: FighterPreview,
  rivalPreview: FighterPreview
): void {
  const youHost = root.querySelector(
    '[data-preview-host="you"]'
  ) as HTMLElement | null;
  const rivalHost = root.querySelector(
    '[data-preview-host="rival"]'
  ) as HTMLElement | null;
  if (youHost) {
    youPreview.mount(
      youHost,
      youHost.querySelector('.cs-preview-status') as HTMLElement | null
    );
  }
  if (rivalHost) {
    rivalPreview.mount(
      rivalHost,
      rivalHost.querySelector('.cs-preview-status') as HTMLElement | null
    );
  }
}
