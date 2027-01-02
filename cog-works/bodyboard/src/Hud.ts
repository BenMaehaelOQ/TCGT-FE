/** Score, combo, time and touch controls. */
import './hud.css';
import { stickAxis } from '../../game/src/input/joystick';
import { isTouchDevice } from '../../game/src/input/touchDevice';
import type { Ride } from './Ride';
import { COMBO_HOLD } from './score';

const STICK_RADIUS = 46;
const number = (n: number) => Math.round(n).toLocaleString('en-US');

export interface HudEvents {
  onExit: () => void;
  onMove: (x: number, z: number) => void;
  onJump: (down: boolean) => void;
  onTrick: (down: boolean) => void;
}

interface Shown {
  ride: Ride;
  secondsLeft: number;
  best: number;
  barrelIn: number;
}

export class Hud {
  private readonly root = document.createElement('div');
  private readonly el: Record<string, HTMLElement> = {};
  private readonly touch = isTouchDevice();
  private readonly events: HudEvents;
  private noteUntil = 0;

  constructor(events: HudEvents) {
    this.events = events;
    this.root.id = 'board-hud';
    this.root.hidden = true;
    const { touch } = this;
    this.root.innerHTML = `
      <div class="board-score"><b data-total>0</b><span data-best></span></div>
      <div class="board-time" data-time role="timer"></div>
      <button type="button" class="board-exit" data-exit>${touch ? 'Back to the hub' : 'Back to the hub (Q)'}</button>
      <div class="board-stoke" data-stoke><span>Stoke</span><i data-fill></i></div>
      <p class="board-note" data-note role="status"></p>
      <div class="board-combo" data-combo>
        <p data-names></p>
        <p class="board-sum"><b data-sum></b><i data-hold></i></p>
      </div>
      <p class="board-tip" data-tip></p>
      ${
        touch
          ? `<div class="board-stick" data-stick><i></i></div>
             <div class="board-buttons">
               <button type="button" data-trick>Spin</button>
               <button type="button" data-jump>Jump</button>
             </div>`
          : ''
      }`;
    document.body.append(this.root);
    for (const e of this.root.querySelectorAll<HTMLElement>('*')) {
      for (const name of Object.keys(e.dataset)) this.el[name] = e;
    }
    this.el.exit!.addEventListener('click', events.onExit);
    if (touch) {
      bindHold(this.el.jump!, events.onJump);
      bindHold(this.el.trick!, events.onTrick);
      bindStick(this.el.stick!, events.onMove);
    }
  }

  show(canExit: boolean, best: number): void {
    this.el.exit!.hidden = !canExit;
    this.note(best ? '' : 'Ride the wave', '');
    this.root.hidden = false;
  }

  hide(): void {
    this.root.hidden = true;
    // A finger still down when the ride ends must not steer what comes next
    this.events.onMove(0, 0);
  }

  trick(name: string, points: number): void {
    this.note(`${name}  +${number(points)}`, 'trick');
  }

  banked(points: number): void {
    if (points) this.note(`+${number(points)}`, 'bank');
  }

  wipeout(why: string, lost: number): void {
    this.note(lost ? `${why}. Lost ${number(lost)}` : why, 'bad');
  }

  render({ ride, secondsLeft, best, barrelIn }: Shown): void {
    const { el } = this;
    const { score } = ride;
    set(el.total!, number(score.total));
    set(el.best!, `Best ${number(Math.max(best, score.total))}`);
    const timed = Number.isFinite(secondsLeft);
    el.time!.hidden = !timed;
    if (timed) set(el.time!, String(Math.max(0, Math.ceil(secondsLeft))));
    el.time!.classList.toggle('low', secondsLeft < 5);

    el.fill!.style.transform = `scaleX(${score.stoke.toFixed(3)})`;
    el.stoke!.classList.toggle('on', score.stoked > 0);
    set(el.stoke!.firstElementChild as HTMLElement, score.stoked > 0 ? 'Stoked: double points' : 'Stoke');

    const open = score.names.length > 0 || score.pending > 0;
    el.combo!.hidden = !open;
    if (open) {
      const last = score.names.slice(-4);
      set(el.names!, (score.names.length > 4 ? '… ' : '') + last.join('  +  '));
      set(el.sum!, `${number(score.pending)} × ${score.multiplier}`);
      el.hold!.style.transform = `scaleX(${Math.max(0, score.hold / COMBO_HOLD).toFixed(3)})`;
    }
    if (performance.now() > this.noteUntil) set(el.note!, '');
    set(el.tip!, this.tip(ride, barrelIn));
    if (this.touch) {
      set(el.jump!, ride.mode === 'air' ? 'Roll' : 'Jump');
      set(el.trick!, ride.mode === 'air' ? 'Invert' : 'Spin');
    }
  }

  /** The one thing worth knowing right now. */
  private tip(ride: Ride, barrelIn: number): string {
    const t = this.touch;
    if (ride.mode === 'wipeout') return '';
    if (ride.mode === 'air') {
      return t
        ? 'Stick sideways: spin · up or down: flip. Finish before you land'
        : 'A D: spin · W S: flip · Space: roll · E: invert. Finish before you land';
    }
    if (ride.inBarrel) return `${ride.barrel.toFixed(1)} s in the barrel · ${t ? 'right' : 'D'}: get out`;
    if (ride.d < 7 && barrelIn > 0) return `${t ? 'Push right' : 'D'}: get away from the white water`;
    if (barrelIn === 0) return `Barrel! Hold ${t ? 'left' : 'A'} to slow down into it`;
    if (barrelIn < 1.5) return 'Barrel coming';
    return t
      ? 'Down for speed, then up the wave. Hold Jump at the top to fly'
      : 'S: down for speed · W: up the wave · hold Space at the top to fly · E: spin';
  }

  private note(text: string, kind: string): void {
    const { note } = this.el;
    set(note!, text);
    note!.dataset.kind = kind;
    this.noteUntil = performance.now() + 1300;
    note!.animate?.(
      [{ transform: 'translateX(-50%) scale(1.25)' }, { transform: 'translateX(-50%) scale(1)' }],
      { duration: 160, easing: 'ease-out' }
    );
  }

  dispose(): void {
    this.root.remove();
  }
}

function set(el: HTMLElement, text: string): void {
  if (el.textContent !== text) el.textContent = text;
}

function bindHold(button: HTMLElement, on: (down: boolean) => void): void {
  button.addEventListener('pointerdown', (e) => {
    button.setPointerCapture(e.pointerId);
    on(true);
  });
  for (const end of ['pointerup', 'pointercancel'] as const) button.addEventListener(end, () => on(false));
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
