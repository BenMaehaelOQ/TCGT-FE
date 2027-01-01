/**
 * ARCH-015: pre-match character select shell.
 * DOM/nav/chart live under ui/select/*; this class owns state + lifecycle.
 */
import type { MageClass } from '../../ability/AbilityCatalog';
import type { FighterSlug } from '../../model/fighterRegistry';
import { parseSeedInput } from '../../world/rng';
import { TRAINING_ROOM_SEED_PHRASE } from '../../world/trainingRoom';
import { FighterPreview } from '../FighterPreview';
import {
  paintChart,
  refreshChartDungeon,
  type ChartPaintState,
} from './selectChart';
import { keyToCode } from './selectHelpers';
import {
  cycleOption,
  handleSelectKey,
  type NavFocus,
  type SelectNavActions,
} from './selectNav';
import {
  bindShellEvents,
  buildShellHtml,
} from './selectShell';
import {
  mountPreviews,
  patchEnterSeal,
  syncSelectUi,
  type PreviewCache,
} from './selectSync';
import {
  defaultCharSelectState,
  type CharSelectState,
} from './types';

export type {
  CharSelectState,
  CharSelectResult,
  NavField,
} from './types';

/**
 * Pre-match character select: you + rival + center chart (seed / map).
 * Shell is painted once; selection changes only patch classes/text
 * (no full-screen innerHTML thrash).
 */
export class CharSelect {
  private root: HTMLElement;
  private state: CharSelectState = defaultCharSelectState();
  private onChange: ((s: CharSelectState) => void) | null = null;
  private onConfirm: ((s: CharSelectState) => void) | null = null;
  private ready = false;
  private bootNote = 'Gathering…';
  private readonly focus: NavFocus = {
    youField: 'fighter',
    rivalField: 'fighter',
  };
  private readonly youPreview = new FighterPreview('tide');
  private readonly rivalPreview = new FighterPreview('ember');
  private readonly chart: ChartPaintState = {
    chartDungeon: null,
    chartFocusStory: null,
    mapSeed: '',
    lastSeedPainted: '',
  };
  /** True after first shell paint — later updates are incremental. */
  private shellBuilt = false;
  private readonly previews: PreviewCache;
  /**
   * ARCH-014: select-phase key ownership. true only while overlay shown
   * (show/hide). When false, WASD is free for gameplay InputMap.
   */
  private listening = true;
  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (!this.listening) return;
    // The spell picker handles its own keys
    if (this.root.querySelector('dialog[open]')) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const code = e.code || keyToCode(e.key);
    if (!code) return;
    if (this.handleKey(code, e.shiftKey)) {
      e.preventDefault();
      e.stopPropagation();
    }
  };

  constructor(host: HTMLElement) {
    this.root = host;
    this.previews = {
      lastYouModel: null,
      lastRivalModel: null,
      youPreview: this.youPreview,
      rivalPreview: this.rivalPreview,
    };
    this.chart.mapSeed = this.state.mapSeed;
    refreshChartDungeon(this.chart, this.state.mapSeed);
    this.ensureShell();
    this.syncUi();
    window.addEventListener('keydown', this.onKeyDown, true);
  }

  getState(): CharSelectState {
    return { ...this.state };
  }

  setReady(ready: boolean): void {
    this.ready = ready;
    if (ready && (this.bootNote === 'Gathering…' || this.bootNote === '')) {
      this.bootNote = 'Ready';
    }
    // Full sync: spell names and colours only exist once class data has loaded
    this.syncUi();
  }

  setBootNote(note: string): void {
    this.bootNote = note;
    this.ensureShell();
    const el = this.root.querySelector('#boot-progress');
    if (el) el.textContent = note;
    if (this.ready) patchEnterSeal(this.root, this.ready, this.bootNote);
  }

  /** Ignore select keys while the loading screen is up. */
  setListening(on: boolean): void {
    this.listening = on;
  }

  isReady(): boolean {
    return this.ready;
  }

  setOnChange(cb: (s: CharSelectState) => void): void {
    this.onChange = cb;
  }

  setOnConfirm(cb: (s: CharSelectState) => void): void {
    this.onConfirm = cb;
  }

  setModel(slug: FighterSlug): void {
    if (this.state.model === slug) {
      this.focus.youField = 'fighter';
      this.syncUi();
      return;
    }
    this.state.model = slug;
    this.focus.youField = 'fighter';
    this.emit();
  }

  setQ(cls: MageClass): void {
    if (this.state.qClass === cls) {
      this.focus.youField = 'q';
      this.syncUi();
      return;
    }
    this.state.qClass = cls;
    this.focus.youField = 'q';
    this.emit();
  }

  setE(cls: MageClass): void {
    if (this.state.eClass === cls) {
      this.focus.youField = 'e';
      this.syncUi();
      return;
    }
    this.state.eClass = cls;
    this.focus.youField = 'e';
    this.emit();
  }

  setRivalModel(slug: FighterSlug): void {
    if (this.state.rivalModel === slug) {
      this.focus.rivalField = 'fighter';
      this.syncUi();
      return;
    }
    this.state.rivalModel = slug;
    this.focus.rivalField = 'fighter';
    this.emit();
  }

  setRivalQ(cls: MageClass): void {
    if (this.state.rivalQClass === cls) {
      this.focus.rivalField = 'q';
      this.syncUi();
      return;
    }
    this.state.rivalQClass = cls;
    this.focus.rivalField = 'q';
    this.emit();
  }

  setRivalE(cls: MageClass): void {
    if (this.state.rivalEClass === cls) {
      this.focus.rivalField = 'e';
      this.syncUi();
      return;
    }
    this.state.rivalEClass = cls;
    this.focus.rivalField = 'e';
    this.emit();
  }

  setMapSeed(raw: string, opts: { silent?: boolean } = {}): void {
    this.state.mapSeed = raw;
    refreshChartDungeon(this.chart, raw);
    if (opts.silent) {
      paintChart(this.root, this.chart);
      const el = this.root.querySelector(
        '[data-map-seed]'
      ) as HTMLInputElement | null;
      if (el && el !== document.activeElement && el.value !== this.state.mapSeed) {
        el.value = this.state.mapSeed;
      }
      this.syncTrainingButton();
      return;
    }
    this.emit();
  }

  /** Switch chart + enter seed to the fixed 100 m training cube. */
  loadTrainingRoom(): void {
    this.setMapSeed(TRAINING_ROOM_SEED_PHRASE, { silent: true });
  }

  /** Rival combat AI on/off. Off = idle practice dummy (still damageable). */
  setCpuBrain(on: boolean): void {
    if (this.state.cpuBrain === on) {
      this.syncCpuBrainButton();
      return;
    }
    this.state.cpuBrain = on;
    this.syncCpuBrainButton();
    this.emit();
  }

  getParsedSeed(): number {
    return parseSeedInput(this.state.mapSeed);
  }

  handleKey(code: string, _shiftKey = false): boolean {
    return handleSelectKey(code, {
      listening: this.listening,
      ready: this.ready,
      root: this.root,
      focus: this.focus,
      state: this.state,
      actions: this.navActions(),
    });
  }

  confirm(): void {
    if (!this.ready) return;
    this.onConfirm?.(this.getState());
  }

  hide(): void {
    this.listening = false;
    this.root.classList.add('hidden');
    this.youPreview.stop();
    this.rivalPreview.stop();
  }

  show(): void {
    this.listening = true;
    this.root.classList.remove('hidden');
    this.ensureShell();
    this.syncUi();
    this.youPreview.start();
    this.rivalPreview.start();
  }

  dispose(): void {
    this.listening = false;
    window.removeEventListener('keydown', this.onKeyDown, true);
    this.youPreview.dispose();
    this.rivalPreview.dispose();
  }

  private navActions(): SelectNavActions {
    return {
      setModel: (s) => this.setModel(s),
      setQ: (c) => this.setQ(c),
      setE: (c) => this.setE(c),
      setRivalModel: (s) => this.setRivalModel(s),
      setRivalQ: (c) => this.setRivalQ(c),
      setRivalE: (c) => this.setRivalE(c),
      confirm: () => this.confirm(),
      syncUi: () => this.syncUi(),
    };
  }

  private emit(): void {
    this.syncUi();
    this.onChange?.(this.getState());
  }

  private ensureShell(): void {
    if (this.shellBuilt && this.root.querySelector('#char-select-card')) return;
    this.buildShell();
  }

  private buildShell(): void {
    this.root.innerHTML = buildShellHtml(
      this.state,
      this.ready,
      this.bootNote
    );
    this.shellBuilt = true;
    this.previews.lastYouModel = null;
    this.previews.lastRivalModel = null;
    this.chart.lastSeedPainted = '';
    bindShellEvents(this.root, {
      cycleModel: (side, delta) =>
        cycleOption(side, 'fighter', delta, this.state, this.navActions()),
      setQ: (c) => this.setQ(c),
      setE: (c) => this.setE(c),
      setRivalQ: (c) => this.setRivalQ(c),
      setRivalE: (c) => this.setRivalE(c),
      setMapSeed: (raw, o) => this.setMapSeed(raw, o),
      loadTrainingRoom: () => this.loadTrainingRoom(),
      setCpuBrain: (on) => this.setCpuBrain(on),
      confirm: () => this.confirm(),
      syncUi: () => this.syncUi(),
    });
    mountPreviews(this.root, this.youPreview, this.rivalPreview);
    paintChart(this.root, this.chart);
    this.syncTrainingButton();
    this.syncCpuBrainButton();
  }

  private syncTrainingButton(): void {
    const btn = this.root.querySelector(
      '[data-map-training]'
    ) as HTMLElement | null;
    if (!btn) return;
    const active =
      this.state.mapSeed.trim().toLowerCase() === TRAINING_ROOM_SEED_PHRASE;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  }

  private syncCpuBrainButton(): void {
    const btn = this.root.querySelector(
      '[data-cpu-brain]'
    ) as HTMLElement | null;
    if (!btn) return;
    const on = this.state.cpuBrain;
    btn.classList.toggle('is-active', on);
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    btn.title = on
      ? 'Rival AI on — fights back'
      : 'Rival AI off — stationary practice target';
    const stateEl = btn.querySelector('[data-cpu-brain-state]');
    if (stateEl) stateEl.textContent = on ? 'On' : 'Off';
  }

  private syncUi(): void {
    this.ensureShell();
    syncSelectUi({
      root: this.root,
      state: this.state,
      focus: this.focus,
      ready: this.ready,
      bootNote: this.bootNote,
      chart: this.chart,
      previews: this.previews,
    });
    this.syncTrainingButton();
    this.syncCpuBrainButton();
  }
}
