/** A card held up to read, with the way to the place on the site where cards are traded. */
import { drawCard, loadArt, type Card } from './cards';

const WIDTH = 750;

export class CardPanel {
  private readonly root = document.createElement('aside');
  private readonly canvas = document.createElement('canvas');
  private card: Card | null = null;

  constructor() {
    this.root.id = 'hub-card';
    this.root.hidden = true;
    [this.canvas.width, this.canvas.height] = [WIDTH, WIDTH * 1.4];
    const trade = document.createElement('a');
    trade.href = '/#whirlpool-swap';
    trade.target = '_blank';
    trade.rel = 'noopener';
    trade.textContent = 'Open the swap market';
    this.root.append(this.canvas, trade);
    document.body.append(this.root);
  }

  get isOpen(): boolean {
    return !!this.card;
  }

  open(card: Card): void {
    this.card = card;
    this.root.setAttribute('aria-label', card.name);
    this.draw(null);
    this.root.hidden = false;
    void loadArt(card).then((art) => art && this.card === card && this.draw(art));
  }

  close(): void {
    this.card = null;
    this.root.hidden = true;
  }

  private draw(art: HTMLImageElement | null): void {
    drawCard(this.canvas.getContext('2d')!, this.card!, art, WIDTH);
  }
}
