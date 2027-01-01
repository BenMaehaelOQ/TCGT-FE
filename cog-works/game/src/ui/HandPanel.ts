import type { SummonDef } from '../data/deck';
import { isTouchDevice } from '../input/touchDevice';
import { renderWavesCard, resolveArt } from './WavesCard';

export interface HandPanelSlot {
  card: SummonDef | null;
  ritualProgress?: number;
  dimmed?: boolean;
  channeling?: boolean;
}

const SLOT_COUNT = 3;
const GAP_PX = 10;
const PAD_Y = 16;
const TITLE_H = 28;

/**
 * Vertical hand on the right — full WavesCard renders spanning screen height.
 * Touch: round medallions showing only the card art, fanned around the
 * movement stick by CSS.
 */
export class HandPanel {
  readonly root: HTMLElement;
  private readonly list: HTMLElement;
  private width = 148;
  private lastSig = '';
  private pips: (HTMLElement | null)[] = [null, null, null];
  private lastSlots: HandPanelSlot[] = [];
  private onResize: (() => void) | null = null;

  constructor(host: HTMLElement, _cardWidth = 148) {
    this.root = document.createElement('div');
    this.root.id = 'hand-panel';
    this.root.innerHTML = `
      <div class="hand-panel-title">Hand</div>
      <div class="hand-panel-list"></div>
    `;
    this.list = this.root.querySelector('.hand-panel-list')!;
    host.appendChild(this.root);
    this.recomputeWidth();
    this.onResize = () => {
      const prev = this.width;
      this.recomputeWidth();
      if (this.width !== prev && this.lastSlots.length) {
        this.lastSig = ''; // force rebuild at new size
        this.render(this.lastSlots);
      }
    };
    window.addEventListener('resize', this.onResize);
  }

  /** Touch: tapping a card plays it. Delegated — cards are rebuilt on change. */
  setOnTap(fn: (slot: number) => void): void {
    this.list.addEventListener('pointerdown', (e) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>('.hand-slot');
      if (!el) return;
      e.preventDefault();
      fn(Number(el.dataset.slot));
    });
  }

  dispose(): void {
    if (this.onResize) window.removeEventListener('resize', this.onResize);
    this.root.remove();
  }

  setVisible(v: boolean): void {
    this.root.style.display = v ? '' : 'none';
    if (v) {
      this.recomputeWidth();
      if (this.lastSlots.length) {
        this.lastSig = '';
        this.render(this.lastSlots);
      }
    }
  }

  /** Size so 3 cards (3:4) + gaps fill viewport height. */
  private recomputeWidth(): void {
    if (isTouchDevice()) {
      const size = Math.round(window.innerHeight * 0.12);
      this.setWidth(Math.min(59, Math.max(39, size)), 0);
      return;
    }
    const chrome = PAD_Y * 2 + TITLE_H;
    const avail = window.innerHeight - chrome - GAP_PX * (SLOT_COUNT - 1);
    const slotH = Math.max(80, avail / SLOT_COUNT);
    // height = width * 4/3  →  width = height * 3/4
    // Cap so it doesn't eat the whole screen on ultrawide short heights
    const width = Math.min(
      Math.floor(slotH * (3 / 4)),
      Math.floor(window.innerWidth * 0.28)
    );
    const card = Math.max(110, width);
    this.setWidth(card, card + 26);
  }

  /** `rail`: how much of the right edge the hand takes up. */
  private setWidth(width: number, rail: number): void {
    this.width = width;
    document.body.style.setProperty('--hand-rail-w', `${rail}px`);
    this.root.style.setProperty('--hand-card-w', `${this.width}px`);
    // The touch buttons match the cards' size
    document.body.style.setProperty('--card-med', `${this.width}px`);
    this.root.style.setProperty('--hand-gap', `${GAP_PX}px`);
  }

  render(slots: HandPanelSlot[]): void {
    this.lastSlots = slots;
    const sig =
      slots
        .map(
          (s) =>
            `${s.card?.id ?? '∅'}:${s.dimmed ? 1 : 0}:${s.channeling ? 1 : 0}`
        )
        .join('|') + `@${this.width}`;

    if (sig !== this.lastSig) {
      this.lastSig = sig;
      this.pips = [null, null, null];
      this.list.replaceChildren();
      slots.forEach((slot, i) => {
        const wrap = document.createElement('div');
        wrap.className =
          'hand-slot' +
          (slot.dimmed ? ' dim' : '') +
          (slot.channeling ? ' channeling' : '') +
          (!slot.card ? ' empty' : '');
        wrap.dataset.slot = String(i);

        const key = document.createElement('span');
        key.className = 'hand-slot-key';
        key.textContent = String(i + 1);
        wrap.appendChild(key);

        const body = document.createElement('div');
        body.className = 'hand-slot-body';

        if (isTouchDevice()) {
          body.classList.add('hand-med');
          if (slot.card) {
            const art = document.createElement('img');
            art.src = resolveArt(slot.card.waves);
            art.alt = slot.card.name;
            art.draggable = false;
            body.appendChild(art);
          }
        } else if (slot.card) {
          renderWavesCard(body, slot.card.waves, { width: this.width });
        } else {
          body.innerHTML = `<div class="hand-empty-card" style="width:${this.width}px;aspect-ratio:3/4">empty</div>`;
        }
        wrap.appendChild(body);

        const pip = document.createElement('div');
        pip.className = 'hand-ritual-pip';
        pip.style.display = 'none';
        wrap.appendChild(pip);
        this.pips[i] = pip;

        this.list.appendChild(wrap);
      });
    }

    slots.forEach((slot, i) => {
      const pip = this.pips[i];
      if (!pip) return;
      if (slot.ritualProgress != null) {
        pip.style.display = '';
        pip.style.height = `${(slot.ritualProgress * 100).toFixed(0)}%`;
        pip.style.setProperty('--charge', `${slot.ritualProgress * 360}deg`);
      } else {
        pip.style.display = 'none';
      }
    });
  }
}
