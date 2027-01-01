/** Full-screen cover between character select and the match. */
export class LoadingScreen {
  private readonly root: HTMLElement;
  private readonly bar: HTMLElement;
  private readonly note: HTMLElement;

  constructor(host: HTMLElement = document.body) {
    this.root = document.createElement('div');
    this.root.id = 'loading-screen';
    this.root.className = 'hidden';
    this.root.innerHTML = `
      <div class="ls-rune" aria-hidden="true">ᛉ</div>
      <div class="ls-title">Preparing the arena</div>
      <div class="ls-track" role="progressbar" aria-label="Loading" aria-valuemin="0" aria-valuemax="100"><span></span></div>
      <p class="ls-note" role="status"></p>
    `;
    this.bar = this.root.querySelector('.ls-track')!;
    this.note = this.root.querySelector('.ls-note')!;
    host.appendChild(this.root);
  }

  /** Resolves once the screen has painted, so blocking work can follow. */
  show(note: string): Promise<void> {
    this.set(0, note);
    this.root.classList.remove('hidden');
    return new Promise((resolve) => {
      // rAF never fires in a hidden tab
      const t = window.setTimeout(resolve, 120);
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          window.clearTimeout(t);
          resolve();
        })
      );
    });
  }

  set(fraction: number, note: string): void {
    const pct = Math.round(Math.max(0, Math.min(1, fraction)) * 100);
    this.bar.setAttribute('aria-valuenow', String(pct));
    (this.bar.firstElementChild as HTMLElement).style.width = `${pct}%`;
    if (this.note.textContent !== note) this.note.textContent = note;
  }

  hide(): void {
    this.root.classList.add('hidden');
  }
}
