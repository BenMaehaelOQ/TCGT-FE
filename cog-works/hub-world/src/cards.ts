/** The game's cards: the list the site uses, and how a card is painted in 3D. */

export interface Card {
  readonly name: string;
  readonly subtitle?: string;
  readonly image: string;
  readonly type: string;
  readonly flavorText?: string;
  readonly level: string;
  readonly stats: { readonly attack?: string; readonly defense?: string } | null;
  readonly hp: { readonly value: string };
  readonly manaCost: { readonly value: string } | ReadonlyArray<{ readonly value: string }>;
  readonly theme?: { readonly header?: { readonly background?: string } };
}

let list: Promise<Card[]> | null = null;
export function loadCards(): Promise<Card[]> {
  list ??= fetch('/data/cardData.json')
    .then((r) => {
      if (!r.ok) throw new Error(`Cards did not load: ${r.status}`);
      return r.json() as Promise<Card[]>;
    })
    .catch((err: unknown) => {
      // The next visit tries again
      list = null;
      throw err;
    });
  return list;
}

/** The small WebP of a card's art, made by `npm run thumbs`. */
export function loadArt(card: Card): Promise<HTMLImageElement | null> {
  return new Promise((done) => {
    const img = new Image();
    img.onload = () => done(img);
    img.onerror = () => done(null);
    img.src = card.image.replace('/arts/', '/thumbs/').replace(/\.\w+$/, '.webp');
  });
}

export const manaOf = (card: Card): string =>
  card.manaCost instanceof Array
    ? card.manaCost.map((m) => m.value).join('+')
    : (card.manaCost as { value: string }).value;

/** The first plain color in the card's own header. */
const tintOf = (card: Card): string =>
  card.theme?.header?.background?.match(/#[0-9a-f]{6}|rgb\([^)]*\)/i)?.[0] ?? '#3a3150';

/** Paints a card 5 wide and 7 high, `w` pixels across, at the context's origin. */
export function drawCard(c: CanvasRenderingContext2D, card: Card, art: HTMLImageElement | null, w: number): void {
  const k = w / 250;
  const line = (text: string, x: number, y: number, size: number, max: number, font = 'Cinzel, Georgia, serif') => {
    c.font = `700 ${size}px ${font}`;
    c.fillText(text, x, y, max);
  };
  c.save();
  c.scale(k, k);
  c.fillStyle = '#14121c';
  c.fillRect(0, 0, 250, 350);
  c.fillStyle = tintOf(card);
  c.fillRect(7, 7, 236, 336);
  c.fillStyle = 'rgb(12 10 20 / 62%)';
  c.fillRect(7, 7, 236, 58);
  c.fillRect(7, 211, 236, 132);
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  for (const [x, color, value] of [[26, '#b3152f', card.hp.value], [54, '#2f55d4', manaOf(card)]] as const) {
    c.fillStyle = color;
    c.beginPath();
    c.arc(x, 24, 12, 0, 7);
    c.fill();
    c.fillStyle = '#fff';
    line(value, x, 25, 14, 20, 'system-ui, sans-serif');
  }
  c.fillStyle = '#f0d48a';
  c.textAlign = 'right';
  line(`LVL ${card.level}`, 234, 25, 13, 80);
  c.fillStyle = '#fff';
  c.textAlign = 'left';
  line(card.name.toUpperCase(), 15, 51, 15, 220);
  if (art) {
    // Cover the window without stretching
    const [aw, ah] = [226, 136];
    const scale = Math.max(aw / art.naturalWidth, ah / art.naturalHeight);
    const [sw, sh] = [aw / scale, ah / scale];
    c.drawImage(art, (art.naturalWidth - sw) / 2, (art.naturalHeight - sh) / 2, sw, sh, 12, 70, aw, ah);
  }
  c.fillStyle = '#e8dcc0';
  line(card.type, 15, 226, 11, 220);
  c.fillStyle = '#fff';
  if (card.subtitle) line(card.subtitle, 15, 248, 14, 220);
  c.fillStyle = '#cfc8dc';
  c.font = 'italic 12px Crimson Text, Georgia, serif';
  let y = 268;
  let row = '';
  for (const word of `${card.flavorText ?? ''} `.split(/(?<= )/)) {
    if (c.measureText(row + word).width > 218) {
      if (y > 300) {
        row = `${row.trimEnd()}…`;
        break;
      }
      c.fillText(row, 15, y);
      row = '';
      y += 14;
    }
    row += word;
  }
  c.fillText(row, 15, y, 222);
  c.fillStyle = '#f0d48a';
  if (card.stats) line(`ATK ${card.stats.attack ?? 0}   DEF ${card.stats.defense ?? 0}`, 15, 331, 14, 220);
  c.restore();
}
