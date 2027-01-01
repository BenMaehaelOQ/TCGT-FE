import { CombatLog } from '../combat/CombatLog';
import type { DungeonMap } from '../world/dungeonTypes';
import { CharSelect } from '../ui/CharSelect';
import { CombatPopouts } from '../ui/CombatPopouts';
import { GameHUD } from '../ui/GameHUD';
import { HandPanel } from '../ui/HandPanel';
import { MatchChrome } from '../ui/MatchChrome';
import { MatchFeedback } from '../ui/MatchFeedback';
import { MatchHudPresenter } from '../ui/MatchHudPresenter';
import { MiniMap } from '../ui/MiniMap';
import { PauseMenu } from '../ui/PauseMenu';
import type { PauseMenuCallbacks } from '../ui/PauseMenu';
import { TouchControls } from '../ui/TouchControls';
import type { GameIntent } from '../input/GameIntent';
import type { InputMap } from '../input/InputMap';
import { isTouchDevice } from '../input/touchDevice';

export interface MatchUiBundleOpts {
  hudHost: HTMLElement;
  appRoot: HTMLElement;
  input: InputMap;
  overlayEl: HTMLElement | null;
  initialMapSeed: string;
  /** Shared FG input chain; created if omitted. */
  combatLog?: CombatLog;
}

/**
 * Char-select + in-match chrome (HUD, minimap, hand, pause).
 */
export class MatchUiBundle {
  readonly feedback: MatchFeedback;
  readonly charSelect: CharSelect;
  readonly hud: GameHUD;
  readonly miniMap: MiniMap;
  readonly handPanel: HandPanel;
  readonly combatLog: CombatLog;
  readonly appRoot: HTMLElement;
  /** Touch devices only. */
  readonly touchControls: TouchControls | null;
  readonly combatPopouts: CombatPopouts;
  readonly pauseMenu: PauseMenu;
  readonly matchChrome: MatchChrome;
  readonly hudPresenter: MatchHudPresenter;
  readonly overlayEl: HTMLElement | null;

  constructor(opts: MatchUiBundleOpts) {
    this.overlayEl = opts.overlayEl;
    this.appRoot = opts.appRoot;
    this.feedback = new MatchFeedback();
    this.hud = new GameHUD(opts.hudHost);
    this.miniMap = new MiniMap(opts.appRoot);
    this.handPanel = new HandPanel(opts.appRoot, 148);
    this.combatLog = opts.combatLog ?? new CombatLog(8);
    const send = (intent: GameIntent) => this.intentSink?.(intent);
    this.touchControls = isTouchDevice()
      ? new TouchControls(opts.appRoot, opts.input, send)
      : null;
    if (this.touchControls) {
      this.miniMap.setMaxPx(104);
      this.handPanel.setOnTap((slot) => send({ type: 'ritual', slot }));
    }
    this.combatPopouts = new CombatPopouts(opts.appRoot);
    this.pauseMenu = new PauseMenu(opts.appRoot);
    this.hudPresenter = new MatchHudPresenter(
      this.hud,
      this.miniMap,
      this.handPanel,
      this.touchControls
    );

    this.charSelect = new CharSelect(
      opts.overlayEl ?? document.createElement('div')
    );
    this.charSelect.setMapSeed(opts.initialMapSeed, { silent: true });

    this.matchChrome = new MatchChrome({
      setMatchHudVisible: (v) => this.hud.setVisible(v),
      setMiniMapVisible: (v) => this.miniMap.setVisible(v),
      setHandVisible: (v) => {
        this.handPanel.setVisible(v);
        this.touchControls?.setVisible(v);
      },
      onEnterPlay: () => this.miniMap.setDungeon(this.currentDungeon),
    });

    this.overlayEl?.addEventListener('click', (e) => {
      e.preventDefault();
    });
  }

  private currentDungeon: DungeonMap | null = null;
  private intentSink: ((intent: GameIntent) => void) | null = null;

  setIntentSink(fn: (intent: GameIntent) => void): void {
    this.intentSink = fn;
  }

  setDungeon(d: DungeonMap): void {
    this.currentDungeon = d;
    this.miniMap.setDungeon(d);
  }

  setPauseCallbacks(cbs: PauseMenuCallbacks): void {
    this.pauseMenu.setCallbacks(cbs);
  }
}
