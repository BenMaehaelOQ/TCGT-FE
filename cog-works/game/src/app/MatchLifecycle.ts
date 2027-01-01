import type { InputMap } from '../input/InputMap';
import type { MatchState } from '../match/MatchState';
import type { MatchFeedback } from '../ui/MatchFeedback';
import type { MatchChrome } from '../ui/MatchChrome';
import type { CharSelect } from '../ui/CharSelect';
import type { PauseMenu } from '../ui/PauseMenu';
import type { ClassAbilitySystem } from '../ability/ClassAbilitySystem';
import type { PlayerCastController } from '../combat/PlayerCastController';
import {
  resolveInputPhase,
  type InputPhase,
} from '../input/InputPhase';
import {
  enterFullscreen,
  leaveFullscreen,
  lockPointer,
  unlockPointer,
} from '../input/touchDevice';

const ENEMY_MAP_LINGER = 2.25;

export interface MatchLifecycleDeps {
  input: InputMap;
  match: MatchState;
  feedback: MatchFeedback;
  matchChrome: MatchChrome;
  charSelect: CharSelect;
  pauseMenu: PauseMenu;
  abilities: ClassAbilitySystem;
  casts: PlayerCastController;
  canvas: HTMLCanvasElement;
  overlayEl: HTMLElement | null;
  isTableReady: () => boolean;
  softReset: () => void;
}

/**
 * Entered / paused / overlay + ARCH-014 input phase ownership.
 * Single source for select | playing | paused | rebind.
 */
export class MatchLifecycle {
  entered = false;
  enteringMatch = false;
  paused = false;
  enemyMapRevealT = 0;
  wasAbilityChanneling = false;
  private readonly d: MatchLifecycleDeps;

  constructor(deps: MatchLifecycleDeps) {
    this.d = deps;
  }

  /**
   * ARCH-014: canonical input phase for routers / MiniMap / CharSelect.
   */
  getInputPhase(): InputPhase {
    return resolveInputPhase({
      entered: this.entered,
      paused: this.paused,
      pauseMenuOpen: this.d.pauseMenu.isOpen,
      rebinding: this.d.pauseMenu.isRebinding,
    });
  }

  pingEnemyMap(seconds = ENEMY_MAP_LINGER): void {
    this.enemyMapRevealT = Math.max(this.enemyMapRevealT, seconds);
  }

  setPaused(on: boolean): void {
    const d = this.d;
    if (on) {
      if (d.abilities.isChanneling || d.casts.abilityHeldSlot != null) {
        d.casts.cancelChannel();
      }
      this.paused = true;
      d.pauseMenu.show();
      unlockPointer();
      leaveFullscreen();
    } else {
      this.paused = false;
      d.pauseMenu.hide();
      if (this.entered) void enterFullscreen();
      if (this.entered && d.match.isLive()) {
        lockPointer(d.canvas);
      }
    }
  }

  forceUnpause(): void {
    this.paused = false;
    this.d.pauseMenu.hide();
  }

  returnToCharSelect(): void {
    const d = this.d;
    this.forceUnpause();
    this.entered = false;
    this.enteringMatch = false;
    d.matchChrome.setPhase('select');
    unlockPointer();
    leaveFullscreen();
    d.input.clearStuck();
    d.softReset();
    d.charSelect.show();
    d.overlayEl?.classList.remove('hidden');
  }

  dismissOverlay(): void {
    const d = this.d;
    if (this.entered) return;
    if (!d.isTableReady()) {
      d.feedback.toast('Still loading…');
      this.enteringMatch = false;
      return;
    }
    this.entered = true;
    this.enteringMatch = false;
    d.charSelect.hide();
    d.overlayEl?.classList.add('hidden');
    d.pauseMenu.hide();
    d.input.clearStuck();
    d.matchChrome.setPhase('playing');
    d.match.beginFromMenu();
    lockPointer(d.canvas);
  }

  /** Clear fog / channel edge flags on soft-reset. */
  resetMapFlags(): void {
    this.enemyMapRevealT = 0;
    this.wasAbilityChanneling = false;
  }
}
