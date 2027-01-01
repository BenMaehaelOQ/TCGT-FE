import type { AbilitySlot } from '../ability/abilityTypes';
import { BINDINGS, type BindKey } from '../input/bindings';
import type { GameIntent } from '../input/GameIntent';
import type { InputMap } from '../input/InputMap';
import { stickAxis } from '../input/joystick';
import type { HudLoadoutSlot } from './GameHUD';
import { ELEMENT_GLOW, touchIcon } from './touchIcons';

const STICK_RADIUS = 51;

export interface TouchControlsModel {
  loadout: [HudLoadoutSlot, HudLoadoutSlot];
  /** 0..1 charge of the spell being held. */
  channelFraction: number;
  wardChanneling: boolean;
  matchEnded: boolean;
}

/**
 * On-screen controls for touch devices: two mirrored button wheels. Left:
 * movement stick with ward and the hand's card medallions. Right: camera stick
 * with crouch, melee, dodge and jump. One spell sits on the inner side of each.
 * Dragging the open canvas also looks around.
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
      <div class="tc-stick-zone" data-stick="move">
        <div class="tc-stick"><div class="tc-knob"></div></div>
      </div>
      <div class="tc-stick-zone tc-look" data-stick="look">
        <div class="tc-stick"><div class="tc-knob">${touchIcon('look')}</div></div>
      </div>
      <div class="tc-arc tc-arc-move">
        <button type="button" class="tc-spell" data-spell="0"><span class="tc-sym"></span><span class="tc-name"></span><span class="tc-cd"></span></button>
        <button type="button" class="tc-spell tc-ward" data-ward>${touchIcon('ward')}<span class="tc-name">Ward</span></button>
      </div>
      <div class="tc-arc tc-arc-look">
        <button type="button" class="tc-spell" data-spell="1"><span class="tc-sym"></span><span class="tc-name"></span><span class="tc-cd"></span></button>
        <button type="button" class="tc-btn" data-melee>${touchIcon('melee')}<span class="tc-name">Melee</span></button>
        <button type="button" class="tc-btn" data-jump>${touchIcon('jump')}<span class="tc-name">Jump</span></button>
        <button type="button" class="tc-btn" data-dodge>${touchIcon('dodge')}<span class="tc-name">Dodge</span></button>
        <button type="button" class="tc-btn" data-crouch>${touchIcon('crouch')}<span class="tc-name">Crouch</span></button>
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

    bindStick(q('[data-stick="move"]'), (x, z) =>
      this.input.setTouchAxis(x, z)
    );
    bindStick(q('[data-stick="look"]'), (x, y) =>
      this.input.setTouchLook(x, y)
    );
    // Dragging the open view turns the camera itself; its stick just shows it
    const canvas = document.getElementById('game-canvas');
    if (canvas) {
      followDrag(canvas, q('[data-stick="look"] .tc-stick'), (e) => [
        e.clientX,
        e.clientY,
      ]);
    }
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
    this.holdKey(q('[data-jump]'), 'jump');
    this.holdKey(q('[data-dodge]'), 'sprint');
    this.holdKey(q('[data-crouch]'), 'crouch');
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
    if (!v) {
      this.input.setTouchAxis(0, 0);
      this.input.setTouchLook(0, 0);
    }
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

  /** Same path as the keyboard, so rebinding keys can't break the button. */
  private holdKey(el: HTMLElement, key: BindKey): void {
    let code = '';
    hold(
      el,
      () => {
        code = BINDINGS[key];
        this.input.handleKeyDown(code);
      },
      () => this.input.handleKeyUp(code)
    );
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

/**
 * Fixed stick. A touch on it steers from its centre; a touch elsewhere in the
 * zone steers from where it landed. Only the knob moves, never the stick.
 */
function bindStick(
  zone: HTMLElement,
  onAxis: (x: number, y: number) => void
): void {
  const stick = zone.querySelector<HTMLElement>('.tc-stick')!;
  followDrag(zone, stick, (e) => {
    const r = stick.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const onStick = Math.hypot(e.clientX - cx, e.clientY - cy) <= r.width / 2;
    return onStick ? [cx, cy] : [e.clientX, e.clientY];
  }, onAxis);
}

/** Move the stick's knob with a one-finger drag on `surface`. */
function followDrag(
  surface: HTMLElement,
  stick: HTMLElement,
  originOf: (e: PointerEvent) => [number, number],
  onAxis?: (x: number, y: number) => void
): void {
  const knob = stick.querySelector<HTMLElement>('.tc-knob')!;
  let id: number | null = null;
  let ox = 0;
  let oy = 0;

  const steer = (e: PointerEvent): void => {
    const dx = e.clientX - ox;
    const dy = e.clientY - oy;
    const axis = stickAxis(dx, dy, STICK_RADIUS);
    onAxis?.(axis.x, axis.z);
    const k = Math.min(1, STICK_RADIUS / Math.max(1, Math.hypot(dx, dy)));
    knob.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
  };
  surface.addEventListener('pointerdown', (e) => {
    if (id != null || (!onAxis && e.pointerType === 'mouse')) return;
    e.preventDefault();
    id = e.pointerId;
    surface.setPointerCapture(id);
    [ox, oy] = originOf(e);
    stick.classList.add('on');
    steer(e);
  });
  surface.addEventListener('pointermove', (e) => {
    if (e.pointerId === id) steer(e);
  });
  const end = (e: PointerEvent): void => {
    if (e.pointerId !== id) return;
    id = null;
    onAxis?.(0, 0);
    knob.style.transform = '';
    stick.classList.remove('on');
  };
  surface.addEventListener('pointerup', end);
  surface.addEventListener('pointercancel', end);
  surface.addEventListener('lostpointercapture', end);
}
