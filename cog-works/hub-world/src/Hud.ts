/** What is on the screen in the hub: time left, what to press, touch controls. */
import './hud.css';
import { stickAxis } from '../../game/src/input/joystick';
import { isTouchDevice } from '../../game/src/input/touchDevice';

const STICK_RADIUS = 46;
const FLASH_MS = 650;

export interface HudEvents {
  onLeave: () => void;
  onJump: () => void;
  /** E, or its button: whatever `use` in `render` offers. */
  onUse: () => void;
  onMove: (x: number, z: number) => void;
}

export class Hud {
  private readonly root = document.createElement('div');
  private readonly flash = document.createElement('div');
  private readonly time: HTMLElement;
  private readonly note: HTMLElement;
  private readonly keys: HTMLElement;
  private readonly leave: HTMLElement;
  private readonly use: HTMLElement | null;
  private readonly touch = isTouchDevice();

  constructor(events: HudEvents) {
    this.root.id = 'hub-hud';
    this.flash.id = 'hub-flash';
    this.root.hidden = true;
    this.root.innerHTML = `
      <div class="hub-top">
        <span data-note></span>
        <span class="hub-time" data-time role="timer"></span>
        <button type="button" class="hub-leave" data-leave>${this.touch ? 'Go back now' : 'Go back now (Enter)'}</button>
      </div>
      <p class="hub-keys" data-keys></p>
      <p class="hub-credit">Map: <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors</a>, Microsoft, Overture Maps · USGS</p>
      ${
        this.touch
          ? `<div class="hub-stick" data-stick><i></i></div>
             <div class="hub-buttons">
               <button type="button" data-use></button>
               <button type="button" data-jump>Jump</button>
             </div>`
          : ''
      }`;
    document.body.append(this.root, this.flash);
    const q = (name: string) => this.root.querySelector<HTMLElement>(`[data-${name}]`);
    this.time = q('time')!;
    this.note = q('note')!;
    this.keys = q('keys')!;
    this.leave = q('leave')!;
    this.use = q('use');
    this.leave.addEventListener('click', events.onLeave);
    this.use?.addEventListener('pointerdown', events.onUse);
    q('jump')?.addEventListener('pointerdown', events.onJump);
    const stick = q('stick');
    if (stick) bindStick(stick, events.onMove);
  }

  show(reason: string, canLeave: boolean): void {
    this.note.dataset.reason = reason;
    set(this.note, reason);
    set(this.time, '');
    this.leave.hidden = !canLeave;
    this.root.hidden = false;
    this.blink();
  }

  hide(): void {
    this.root.hidden = true;
    this.blink();
  }

  /** Covers the cut between the match and the hub. */
  private blink(): void {
    this.flash.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: FLASH_MS,
      easing: 'ease-in',
    });
  }

  /** `seconds` is Infinity for a visit without an end. */
  render(m: {
    seconds: number;
    others: number;
    driving: boolean;
    use: { does: string; button: string } | null;
  }): void {
    const timed = Number.isFinite(m.seconds);
    this.time.hidden = !timed;
    if (timed) set(this.time, `Back in ${Math.max(0, Math.ceil(m.seconds))}`);
    const company = m.others ? ` · ${m.others} other${m.others > 1 ? 's' : ''} here` : '';
    set(this.note, `${this.note.dataset.reason}${company}`);
    if (this.use) {
      this.use.hidden = !m.driving && !m.use;
      set(this.use, m.driving ? 'Get out' : (m.use?.button ?? ''));
      this.keys.hidden = true;
      return;
    }
    set(
      this.keys,
      m.driving
        ? 'W S: gas and brake · A D: steer · E: get out'
        : m.use
          ? `E: ${m.use.does}`
          : 'W A S D: run · Space: jump · Mouse or arrow keys: look'
    );
  }
}

function set(el: HTMLElement, text: string): void {
  if (el.textContent !== text) el.textContent = text;
}

function bindStick(stick: HTMLElement, onMove: (x: number, z: number) => void): void {
  const knob = stick.querySelector('i')!;
  let id: number | null = null;
  const steer = (e: PointerEvent) => {
    const box = stick.getBoundingClientRect();
    const a = stickAxis(
      e.clientX - box.left - box.width / 2,
      e.clientY - box.top - box.height / 2,
      STICK_RADIUS
    );
    knob.style.transform = `translate(${a.x * STICK_RADIUS}px, ${a.z * STICK_RADIUS}px)`;
    onMove(a.x, a.z);
  };
  stick.addEventListener('pointerdown', (e) => {
    id = e.pointerId;
    stick.setPointerCapture(id);
    steer(e);
  });
  stick.addEventListener('pointermove', (e) => {
    if (e.pointerId === id) steer(e);
  });
  const end = (e: PointerEvent) => {
    if (e.pointerId !== id) return;
    id = null;
    knob.style.transform = '';
    onMove(0, 0);
  };
  stick.addEventListener('pointerup', end);
  stick.addEventListener('pointercancel', end);
}
