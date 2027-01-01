import type { AbilitySlot } from '../ability/abilityTypes';
import { BINDINGS } from '../input/bindings';
import type { GameIntent } from '../input/GameIntent';
import type { InputMap } from '../input/InputMap';
import { stickAxis } from '../input/joystick';
import type { HudLoadoutSlot } from './GameHUD';
import { ELEMENT_GLOW, touchIcon } from './touchIcons';

const STICK_RADIUS = 52;

export interface TouchControlsModel {
  loadout: [HudLoadoutSlot, HudLoadoutSlot];
  /** 0..1 charge of the spell being held. */
  channelFraction: number;
  wardChanneling: boolean;
  matchEnded: boolean;
}

/**
 * On-screen controls for touch devices: joystick + ward (left), spells
 * (bottom centre), melee + jump (right). Look is a drag on the canvas itself.
 * Elements are built once — a held button must survive HUD repaints.
 */
export class TouchControls {
  private readonly root: HTMLElement;
  private readonly spells: HTMLElement[];
  private readonly ward: HTMLElement;
  private readonly rematch: HTMLElement;
  private readonly input: InputMap;
  private readonly send: (intent: GameIntent) => void;
  private lastSig = '';

  constructor(
    host: HTMLElement,
    input: InputMap,
    send: (intent: GameIntent) => void
  ) {
    this.input = input;
    this.send = send;
    this.root = document.createElement('div');
    this.root.id = 'touch-controls';
    this.root.innerHTML = `
      <div class="tc-stick-zone" data-stick>
        <div class="tc-stick"><div class="tc-knob"></div></div>
      </div>
      <div class="tc-spells">
        <button type="button" class="tc-spell" data-spell="0"><span class="tc-sym"></span><span class="tc-name"></span><span class="tc-cd"></span></button>
        <button type="button" class="tc-spell" data-spell="1"><span class="tc-sym"></span><span class="tc-name"></span><span class="tc-cd"></span></button>
      </div>
      <button type="button" class="tc-spell tc-ward" data-ward>${touchIcon('ward')}<span class="tc-name">Ward</span></button>
      <div class="tc-actions">
        <button type="button" class="tc-btn" data-melee>${touchIcon('melee')}<span class="tc-name">Melee</span></button>
        <button type="button" class="tc-btn tc-jump" data-jump>${touchIcon('jump')}<span class="tc-name">Jump</span></button>
      </div>
      <button type="button" class="tc-pause" data-pause aria-label="Pause">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>
      </button>
      <button type="button" class="tc-rematch hidden" data-rematch>New match</button>
    `;
    host.appendChild(this.root);
    this.root.addEventListener('contextmenu', (e) => e.preventDefault());

    const q = (sel: string) => this.root.querySelector<HTMLElement>(sel)!;
    this.spells = [q('[data-spell="0"]'), q('[data-spell="1"]')];
    this.ward = q('[data-ward]');
    this.rematch = q('[data-rematch]');

    this.bindStick(q('[data-stick]'));
    this.spells.forEach((el, i) => {
      const slot = i as AbilitySlot;
      hold(
        el,
        () => this.send({ type: 'cast_begin', slot }),
        () => this.send({ type: 'cast_release', slot })
      );
    });
    hold(
      this.ward,
      () => this.send({ type: 'ward_begin' }),
      () => this.send({ type: 'ward_release' })
    );
    // Same path as the keyboard, so rebinding keys can't break the button.
    let jumpCode = '';
    hold(
      q('[data-jump]'),
      () => {
        jumpCode = BINDINGS.jump;
        this.input.handleKeyDown(jumpCode);
      },
      () => this.input.handleKeyUp(jumpCode)
    );
    hold(q('[data-melee]'), () => this.send({ type: 'melee' }));
    q('[data-pause]').addEventListener('click', () =>
      this.send({ type: 'pause_toggle' })
    );
    this.rematch.addEventListener('click', () =>
      this.send({ type: 'force_new_match' })
    );
    this.setVisible(false);
  }

  setVisible(v: boolean): void {
    this.root.style.display = v ? '' : 'none';
    if (!v) this.input.setTouchAxis(0, 0);
  }

  render(m: TouchControlsModel): void {
    const sig = m.loadout
      .map(
        (s) =>
          `${s.element}|${s.ability}|${s.cooldown.toFixed(1)}|${s.channeling ? m.channelFraction.toFixed(2) : ''}`
      )
      .concat(String(m.wardChanneling), String(m.matchEnded))
      .join(';');
    if (sig === this.lastSig) return;
    this.lastSig = sig;

    m.loadout.forEach((s, i) => {
      const el = this.spells[i]!;
      const cooling = s.cooldown > 0.05;
      if (el.dataset.element !== s.element) {
        el.dataset.element = s.element;
        el.style.setProperty('--lo', ELEMENT_GLOW[s.element]);
        el.querySelector('.tc-sym')!.innerHTML = touchIcon(s.element);
      }
      el.style.setProperty(
        '--charge',
        `${s.channeling ? Math.round(m.channelFraction * 360) : 0}deg`
      );
      el.classList.toggle('cooling', cooling);
      el.classList.toggle('channeling', s.channeling);
      el.querySelector('.tc-name')!.textContent = s.ability;
      el.querySelector('.tc-cd')!.textContent = cooling
        ? String(Math.ceil(s.cooldown))
        : '';
    });
    this.ward.classList.toggle('channeling', m.wardChanneling);
    this.rematch.classList.toggle('hidden', !m.matchEnded);
  }

  /** Floating stick: re-centres under the thumb, rests bottom-left. */
  private bindStick(zone: HTMLElement): void {
    const stick = zone.querySelector<HTMLElement>('.tc-stick')!;
    const knob = zone.querySelector<HTMLElement>('.tc-knob')!;
    let id: number | null = null;
    let cx = 0;
    let cy = 0;

    zone.addEventListener('pointerdown', (e) => {
      if (id != null) return;
      e.preventDefault();
      id = e.pointerId;
      zone.setPointerCapture(id);
      const r = zone.getBoundingClientRect();
      cx = e.clientX;
      cy = e.clientY;
      stick.style.left = `${cx - r.left}px`;
      stick.style.top = `${cy - r.top}px`;
      stick.classList.add('on');
    });
    zone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== id) return;
      const dx = e.clientX - cx;
      const dy = e.clientY - cy;
      const axis = stickAxis(dx, dy, STICK_RADIUS);
      this.input.setTouchAxis(axis.x, axis.z);
      const k = Math.min(1, STICK_RADIUS / Math.max(1, Math.hypot(dx, dy)));
      knob.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
    });
    const end = (e: PointerEvent): void => {
      if (e.pointerId !== id) return;
      id = null;
      this.input.setTouchAxis(0, 0);
      knob.style.transform = '';
      stick.style.left = '';
      stick.style.top = '';
      stick.classList.remove('on');
    };
    zone.addEventListener('pointerup', end);
    zone.addEventListener('pointercancel', end);
    zone.addEventListener('lostpointercapture', end);
  }
}

/** Press/release pair that always releases, even if the finger slides off. */
function hold(el: HTMLElement, down: () => void, up?: () => void): void {
  let id: number | null = null;
  el.addEventListener('pointerdown', (e) => {
    if (id != null) return;
    e.preventDefault();
    id = e.pointerId;
    el.setPointerCapture(id);
    el.classList.add('pressed');
    down();
  });
  const end = (e: PointerEvent): void => {
    if (e.pointerId !== id) return;
    id = null;
    el.classList.remove('pressed');
    up?.();
  };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
  el.addEventListener('lostpointercapture', end);
}
