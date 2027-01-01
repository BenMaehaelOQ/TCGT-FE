/**
 * Wordless match feedback (hurt flash, refused-action shake).
 * Gameplay systems report events through toast()/setStatus(); there is no
 * on-screen text for them, dev builds log them to the console instead.
 */
export class MatchFeedback {
  setStatus(msg: string): void {
    if (import.meta.env.DEV) console.debug('[match]', msg);
  }

  toast(msg: string): void {
    if (import.meta.env.DEV) console.debug('[match]', msg);
  }

  /** Shake the card or spell the player just tried and could not use. */
  deny(kind: 'card' | 'spell', slot: number): void {
    const sel =
      kind === 'card'
        ? `#hand-panel [data-slot="${slot}"]`
        : `.lo-slot:nth-child(${slot + 1}), [data-spell="${slot}"]`;
    document.querySelectorAll<HTMLElement>(sel).forEach((el) => {
      el.classList.remove('denied');
      void el.offsetWidth;
      el.classList.add('denied');
    });
  }

  flashHurt(): void {
    let el = document.getElementById('hurt-flash');
    if (!el) {
      el = document.createElement('div');
      el.id = 'hurt-flash';
      document.getElementById('app')?.appendChild(el);
    }
    el.classList.remove('on');
    void el.offsetWidth;
    el.classList.add('on');
  }
}
