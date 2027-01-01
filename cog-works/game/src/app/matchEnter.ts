/**
 * Character-select → match enter flow (extracted from GameSession).
 * Keeps enter/boot policy out of the frame loop.
 */

import type { FighterSlug } from '../model/fighterRegistry';
import { isCatalogLoaded } from '../ability/AbilityCatalog';
import { parseSeedInput } from '../world/rng';
/** Char-select state — public via ui/CharSelect. */
export type { CharSelectState } from '../ui/CharSelect';
import type { CharSelectState } from '../ui/CharSelect';
import { matchAssetUrls, preloadGlbs } from './matchPreload';

export interface MatchEnterHost {
  getEntered: () => boolean;
  isTableReady: () => boolean;
  isEnteringMatch: () => boolean;
  setEnteringMatch: (v: boolean) => void;
  applyPreMatchLoadout: (s: CharSelectState) => void;
  getDungeonSeed: () => number;
  rebuildDungeon: (seed: number) => void;
  ensureEnemy: () => void;
  applyRivalFromSelect: () => void;
  loadFighter: (
    slug: FighterSlug,
    opts?: { idleOnly?: boolean }
  ) => Promise<boolean>;
  playerReady: () => boolean;
  setBootNote: (n: string) => void;
  toast: (msg: string) => void;
  dismissOverlay: () => void;
  /** Resolves once the loading screen is on screen. */
  showLoading: (note: string) => Promise<void>;
  setLoading: (fraction: number, note: string) => void;
  hideLoading: () => void;
  /** Model slugs of every card that can be summoned. */
  summonSlugs: () => string[];
  rivalReady: () => Promise<void>;
  spellPropsReady: () => Promise<unknown>;
  getCurrentFighterSlug: () => FighterSlug;
  prefetchOnChange: (slug: FighterSlug) => void;
}

/** Pre-match loadout change (not in-match). */
export function onCharSelectChange(
  host: MatchEnterHost,
  s: CharSelectState
): void {
  if (
    !host.getEntered() &&
    host.isTableReady() &&
    s.model !== host.getCurrentFighterSlug()
  ) {
    host.prefetchOnChange(s.model);
  }
  if (!host.getEntered()) {
    host.applyPreMatchLoadout(s);
  }
}

/** Space/confirm enter: everything the match needs loads before it opens. */
export function onCharSelectConfirm(
  host: MatchEnterHost,
  s: CharSelectState
): void {
  if (!host.isTableReady()) {
    host.toast('Still loading table data…');
    return;
  }
  if (!isCatalogLoaded()) {
    host.toast('Class data still loading…');
    return;
  }
  if (host.isEnteringMatch()) return;
  host.setEnteringMatch(true);

  void enterMatch(host, s).finally(() => host.setEnteringMatch(false));
}

/** Give up waiting on files when nothing has arrived for this long. */
const STALL_MS = 15000;

async function enterMatch(
  host: MatchEnterHost,
  s: CharSelectState
): Promise<void> {
  const fail = (note: string, toast: string): void => {
    host.hideLoading();
    host.toast(toast);
    host.setBootNote(note);
  };

  try {
    // Painted before the map build, which blocks the page
    await host.showLoading('Building the map…');
    host.applyPreMatchLoadout(s);

    const nextSeed = parseSeedInput(s.mapSeed);
    if (nextSeed !== host.getDungeonSeed()) {
      const url = new URL(location.href);
      url.searchParams.set('seed', s.mapSeed.trim() || String(nextSeed));
      history.replaceState(null, '', url.toString());
      host.rebuildDungeon(nextSeed);
    }
    host.ensureEnemy();
    host.applyRivalFromSelect();

    const note = 'Loading fighters and animations…';
    let lastProgress = performance.now();
    const preload = preloadGlbs(
      matchAssetUrls([s.model, s.rivalModel], host.summonSlugs()),
      (f) => {
        lastProgress = performance.now();
        host.setLoading(0.05 + f * 0.85, note);
      }
    );
    const ready = (async () => {
      await preload;
      host.setLoading(0.92, 'Waking the fighters…');
      const ok =
        (await host.loadFighter(s.model)) || (await host.loadFighter(s.model));
      await Promise.all([host.rivalReady(), host.spellPropsReady()]);
      return ok;
    })();

    const ok = await Promise.race([
      ready,
      stalled(() => lastProgress, STALL_MS),
    ]);
    if (!ok && !host.playerReady()) {
      fail(
        'Fighter load failed · pick another',
        'Fighter failed to load — try another model'
      );
      return;
    }
    host.setLoading(1, 'Ready');
    host.dismissOverlay();
    host.hideLoading();
  } catch (err) {
    console.error(err);
    fail(`Load error · ${String(err)}`, 'Fighter load error');
  }
}

/** Resolves false once `last()` is older than `ms`. */
function stalled(last: () => number, ms: number): Promise<false> {
  return new Promise((resolve) => {
    const t = window.setInterval(() => {
      if (performance.now() - last() < ms) return;
      window.clearInterval(t);
      resolve(false);
    }, 500);
  });
}
