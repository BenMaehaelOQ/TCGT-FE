import type { EnemyController } from '../actor/EnemyController';
import type { PlayerController } from '../actor/PlayerController';
import type { GearLoadout } from '../combat/GearLoadout';
import {
  getClassDef,
  type ClassAbilitySystem,
} from '../ability/ClassAbilitySystem';
import type { HandSystem } from '../hand/HandSystem';
import type { Combatant } from '../match/Combatant';
import type { MatchState } from '../match/MatchState';
import { fighterLabel } from '../model/fighterRegistry';
import type { RitualSystem } from '../ritual/RitualSystem';
import type { SummonSystem } from '../summon/SummonSystem';
import type { CharSelect } from './CharSelect';
import type { GameHUD, HudLoadoutSlot } from './GameHUD';
import type { HandPanel } from './HandPanel';
import type { MiniMap } from './MiniMap';
import type { TouchControls } from './TouchControls';
import { FEEL } from '../data/feel';

export interface HudPresentInput {
  player: PlayerController;
  enemy: EnemyController | null;
  playerPool: Combatant;
  enemyPool: Combatant;
  match: MatchState;
  hand: HandSystem;
  rituals: RitualSystem;
  abilities: ClassAbilitySystem;
  summons: SummonSystem;
  rivalGear: GearLoadout;
  charSelect: CharSelect;
  paused: boolean;
  enemyMapRevealT: number;
  wasAbilityChanneling: boolean;
  dt: number;
  /** Mutate reveal timer / channel edge for fog. */
  setEnemyMapRevealT: (t: number) => void;
  setWasAbilityChanneling: (v: boolean) => void;
  pingEnemyMap: (seconds?: number) => void;
  wardChanneling?: boolean;
}

/**
 * Paints match HUD, minimap, and hand rail from live systems.
 */
/** Minimap paint rate (FPS). */
const MINIMAP_HZ = 15;
const MINIMAP_PERIOD = 1 / MINIMAP_HZ;

export class MatchHudPresenter {
  private readonly hud: GameHUD;
  private readonly miniMap: MiniMap;
  private readonly handPanel: HandPanel;
  private readonly touchControls: TouchControls | null;
  /** Accumulator for 15 Hz minimap. */
  private miniMapAcc = MINIMAP_PERIOD;

  constructor(
    hud: GameHUD,
    miniMap: MiniMap,
    handPanel: HandPanel,
    touchControls: TouchControls | null = null
  ) {
    this.hud = hud;
    this.miniMap = miniMap;
    this.handPanel = handPanel;
    this.touchControls = touchControls;
  }

  present(input: HudPresentInput): void {
    const {
      player,
      enemy,
      playerPool,
      enemyPool,
      match,
      hand,
      rituals,
      abilities,
      summons,
      rivalGear,
      charSelect,
      paused,
      dt,
    } = input;

    const snap = match.getSnapshot();
    const ritual = rituals.getActive();
    const qDef = getClassDef(abilities.loadout[0]);
    const eDef = getClassDef(abilities.loadout[1]);
    const ch = abilities.channelingSlot;
    const cs = charSelect.getState();

    const loadout: [HudLoadoutSlot, HudLoadoutSlot] = [
      {
        key: 'Q',
        element: abilities.loadout[0],
        name: qDef.name,
        ability: qDef.ability,
        cooldown: abilities.cooldown(0),
        channeling: ch === 0,
        color: qDef.color,
      },
      {
        key: 'E',
        element: abilities.loadout[1],
        name: eDef.name,
        ability: eDef.ability,
        cooldown: abilities.cooldown(1),
        channeling: ch === 1,
        color: eDef.color,
      },
    ];

    this.hud.render({
      player: playerPool,
      enemy: enemyPool,
      match: snap,
      playerLabel: `You · ${fighterLabel(cs.model)}`,
      enemyLabel: `Rival · ${fighterLabel(cs.rivalModel)} · Q ${cs.rivalQClass}/E ${cs.rivalEClass}${rivalGear.active ? ` · ${rivalGear.active.name}` : ''}`,
      wardAbsorb: playerPool.wardAbsorb,
      wardMax: FEEL.wardMaxCharges,
      wardChanneling: input.wardChanneling === true,
      summonCount: {
        player: summons.count('player'),
        enemy: summons.count('enemy'),
      },
      loadout,
    });

    // Chart fog
    let enemyMapRevealT = input.enemyMapRevealT;
    let wasAbilityChanneling = input.wasAbilityChanneling;
    if (!paused && match.isLive()) {
      enemyMapRevealT = Math.max(0, enemyMapRevealT - dt);
      if (abilities.isChanneling) {
        enemyMapRevealT = Math.max(enemyMapRevealT, 0.2);
      } else if (wasAbilityChanneling) {
        input.pingEnemyMap();
        enemyMapRevealT = Math.max(enemyMapRevealT, 2.25);
      }
      wasAbilityChanneling = abilities.isChanneling;
    }
    input.setEnemyMapRevealT(enemyMapRevealT);
    input.setWasAbilityChanneling(wasAbilityChanneling);

    // Minimap @ 15 Hz — full HUD still every frame
    this.miniMapAcc += dt;
    if (this.miniMapAcc >= MINIMAP_PERIOD) {
      this.miniMapAcc = 0;
      const summonList = summons.getAll().filter((s) => !s.fizzling);
      const summonReveal = summonList.length > 0;
      const enemyRevealed = enemyMapRevealT > 0 || summonReveal;
      this.miniMap.update({
        player: {
          x: player.position.x,
          z: player.position.z,
          y: player.position.y,
        },
        enemy:
          enemy && enemyRevealed
            ? {
                x: enemy.position.x,
                z: enemy.position.z,
                y: enemy.position.y,
              }
            : null,
        summons: summonList.map((s) => ({
          x: s.position.x,
          z: s.position.z,
          y: s.position.y,
          owner: s.owner,
        })),
        enemyRevealed,
      });
    }

    const pendingSlot = hand.pendingSlot;
    const ritualProg =
      ritual == null
        ? undefined
        : ritual.phase === 'handoff'
          ? 1
          : ritual.progress;
    this.handPanel.render(
      hand.slots.map((s, i) => ({
        card: s.card,
        dimmed: s.card != null && playerPool.mana < s.card.cost,
        channeling: pendingSlot === i && ritual != null,
        ritualProgress: pendingSlot === i ? ritualProg : undefined,
      }))
    );

    this.touchControls?.render({
      loadout,
      channelFraction: abilities.channelFraction,
      wardChanneling: input.wardChanneling === true,
      matchEnded: snap.phase === 'match_end',
    });
  }
}
