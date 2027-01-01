import { BINDINGS, isMoveCode, moveAxisFromCodes } from './bindings';
import { FEEL } from '../data/feel';

export interface DoubleTapEvent {
  code: string;
  /** Camera-relative wish dir at tap time, if computable later by consumer. */
  at: number;
}

/**
 * Tracks pressed keys + double-tap (WASD) and single-tap dodge (Shift).
 * Jump is edge-queued like dodge so a tap that ends before the next frame
 * still registers (held-only polling misses those).
 */
export class InputMap {
  readonly down = new Set<string>();
  /** On-screen joystick, unit disk. Zero when untouched. */
  private touchAxis = { x: 0, z: 0 };
  /** On-screen camera stick, unit disk: x turns right, y looks down. */
  readonly touchLook = { x: 0, y: 0 };
  private lastTapCode: string | null = null;
  private lastTapAt = 0;
  /** Must release move key before second tap counts. */
  private lastTapReleased = false;
  private pendingDoubleTap: DoubleTapEvent | null = null;
  /** Edge-triggered dodge from Shift / rebind (sprint binding). */
  private pendingDodgeTap = false;
  /** Edge-triggered jump press (survives until consumed, even if released). */
  private pendingJumpTap = false;

  /** ShiftLeft OR ShiftRight count as dodge if bound to either Shift. */
  private dodgeCodes(): string[] {
    const b = BINDINGS.sprint;
    if (b === 'ShiftLeft' || b === 'ShiftRight') return ['ShiftLeft', 'ShiftRight'];
    return [b];
  }

  private isJumpCode(code: string): boolean {
    return code === BINDINGS.jump;
  }

  /** Testable key handlers (also used by attach). */
  handleKeyDown(code: string, opts?: { repeat?: boolean; now?: number }): void {
    if (opts?.repeat) return;
    this.down.add(code);

    if (this.dodgeCodes().includes(code)) {
      this.pendingDodgeTap = true;
    }

    if (this.isJumpCode(code)) {
      this.pendingJumpTap = true;
    }

    if (isMoveCode(code)) {
      const now = opts?.now ?? performance.now() / 1000;
      if (
        this.lastTapCode === code &&
        this.lastTapReleased &&
        now - this.lastTapAt <= FEEL.doubleTapWindow
      ) {
        this.pendingDoubleTap = { code, at: now };
        this.lastTapCode = null;
        this.lastTapAt = 0;
        this.lastTapReleased = false;
      } else {
        this.lastTapCode = code;
        this.lastTapAt = now;
        this.lastTapReleased = false;
      }
    }
  }

  handleKeyUp(code: string): void {
    this.down.delete(code);
    if (isMoveCode(code) && this.lastTapCode === code) {
      this.lastTapReleased = true;
    }
    if (code === 'ShiftLeft' || code === 'ShiftRight') {
      this.down.delete('ShiftLeft');
      this.down.delete('ShiftRight');
    }
  }

  attach(target: Window | HTMLElement = window): () => void {
    const onDown = (e: Event) => {
      const ke = e as KeyboardEvent;
      if (isTypingTarget(ke.target)) return;
      if (ke.ctrlKey || ke.metaKey || ke.altKey) return;
      // Space scrolls the page / can blur the canvas → clearStuck nukes input.
      if (this.isJumpCode(ke.code)) ke.preventDefault();
      this.handleKeyDown(ke.code, { repeat: ke.repeat });
    };

    const onUp = (e: Event) => {
      const ke = e as KeyboardEvent;
      if (isTypingTarget(ke.target)) return;
      if (this.isJumpCode(ke.code)) ke.preventDefault();
      this.handleKeyUp(ke.code);
    };

    const onBlur = () => {
      this.clearStuck();
    };

    target.addEventListener('keydown', onDown);
    target.addEventListener('keyup', onUp);
    window.addEventListener('blur', onBlur);

    return () => {
      target.removeEventListener('keydown', onDown);
      target.removeEventListener('keyup', onUp);
      window.removeEventListener('blur', onBlur);
    };
  }

  setTouchAxis(x: number, z: number): void {
    this.touchAxis.x = x;
    this.touchAxis.z = z;
  }

  setTouchLook(x: number, y: number): void {
    this.touchLook.x = x;
    this.touchLook.y = y;
  }

  /** Move wish from the joystick if it is held, else the keys. */
  moveAxis(): { x: number; z: number } {
    const t = this.touchAxis;
    return t.x !== 0 || t.z !== 0 ? t : moveAxisFromCodes(this.down);
  }

  isDown(code: string): boolean {
    return this.down.has(code);
  }

  isBoundDown(bindCode: string): boolean {
    if (bindCode === 'ShiftLeft' || bindCode === 'ShiftRight') {
      return this.dodgeCodes().some((c) => this.down.has(c));
    }
    return this.down.has(bindCode);
  }

  /** @deprecated Shift is dodge; kept false so nothing treats it as hold-sprint. */
  get sprint(): boolean {
    return false;
  }

  /** Dodge key currently held (Shift by default). */
  get dodgeHeld(): boolean {
    return this.dodgeCodes().some((c) => this.down.has(c));
  }

  get jump(): boolean {
    return this.down.has(BINDINGS.jump);
  }

  get crouch(): boolean {
    return this.down.has(BINDINGS.crouch);
  }

  /** Consume one double-tap if present. */
  consumeDoubleTap(): DoubleTapEvent | null {
    const e = this.pendingDoubleTap;
    this.pendingDoubleTap = null;
    return e;
  }

  /** Consume Shift (or rebind) edge dodge press. */
  consumeDodgeTap(): boolean {
    const v = this.pendingDodgeTap;
    this.pendingDodgeTap = false;
    return v;
  }

  /** Consume jump edge press (one-shot, even if key already released). */
  consumeJumpTap(): boolean {
    const v = this.pendingJumpTap;
    this.pendingJumpTap = false;
    return v;
  }

  clearStuck(): void {
    this.down.clear();
    this.setTouchAxis(0, 0);
    this.setTouchLook(0, 0);
    this.pendingDoubleTap = null;
    this.pendingDodgeTap = false;
    this.pendingJumpTap = false;
    this.lastTapCode = null;
    this.lastTapReleased = false;
  }
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  );
}
