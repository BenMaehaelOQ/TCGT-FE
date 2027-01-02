/**
 * The card shop inside. Walls and ceiling can only be seen from within, so the
 * camera may stand behind them without losing sight of the player.
 */
import * as THREE from 'three';
import { drawCard, loadArt, loadCards, type Card } from './cards';
import { CARD, COUNTER, ROOM, ROOM_EXIT, STAND, cardSlots, type Slot } from './shop';

/** Cards are painted side by side on shared pictures. */
const SHEET = { size: 2048, across: 8, down: 5, width: 250 } as const;
const PER_SHEET = SHEET.across * SHEET.down;

export interface ShelfCard {
  readonly card: Card;
  readonly slot: Slot;
}

export interface ShopView {
  readonly root: THREE.Group;
  readonly shelf: readonly ShelfCard[];
  /** Puts the golden frame around a card, or takes it away. */
  mark(at: Slot | null): void;
  update(time: number): void;
}

const lambert = (color: number) => new THREE.MeshLambertMaterial({ color });

function plane(w: number, h: number, material: THREE.Material, at: [number, number, number], yaw = 0): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
  mesh.position.set(...at);
  mesh.rotation.y = yaw;
  return mesh;
}

function block(x0: number, y0: number, z0: number, w: number, h: number, d: number, color: number): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), lambert(color));
  mesh.position.set(x0, y0 + h / 2, z0);
  return mesh;
}

function lettering(text: string, w: number, h: number): THREE.MeshBasicMaterial {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [w, h];
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#20142e';
  c.fillRect(0, 0, w, h);
  c.fillStyle = '#ffd98a';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.font = `700 ${h * 0.6}px Cinzel, Georgia, serif`;
  c.fillText(text, w / 2, h * 0.54, w * 0.92);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshBasicMaterial({ map });
}

/** One sheet of cards; its picture fills in as the art arrives. */
function createSheet(shelf: readonly ShelfCard[]): THREE.Mesh {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SHEET.size;
  const c = canvas.getContext('2d')!;
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const [w, h] = [SHEET.width, SHEET.width * 1.4];
  const position: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  const paint = (i: number, art: HTMLImageElement | null) => {
    c.save();
    c.translate((i % SHEET.across) * w, Math.floor(i / SHEET.across) * h);
    drawCard(c, shelf[i]!.card, art, w);
    c.restore();
  };
  shelf.forEach(({ slot: s }, i) => {
    paint(i, null);
    const [rx, rz] = [(Math.cos(s.yaw) * CARD.width) / 2, (-Math.sin(s.yaw) * CARD.width) / 2];
    const [u, v] = [((i % SHEET.across) * w) / SHEET.size, (Math.floor(i / SHEET.across) * h) / SHEET.size];
    const [du, dv] = [w / SHEET.size, h / SHEET.size];
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
      position.push(s.x + rx * sx, s.y + (CARD.height / 2) * sy, s.z + rz * sx);
      uv.push(u + (sx > 0 ? du : 0), 1 - v - (sy > 0 ? 0 : dv));
    }
    index.push(...[0, 1, 2, 0, 2, 3].map((n) => i * 4 + n));
  });
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  shape.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  shape.setIndex(index);
  void Promise.all(shelf.map(({ card }, i) => loadArt(card).then((art) => art && paint(i, art)))).then(() => {
    map.needsUpdate = true;
  });
  return new THREE.Mesh(shape, new THREE.MeshBasicMaterial({ map }));
}

export function createShop(): ShopView {
  const { x, y, z, width: w, depth: d, height: h } = ROOM;
  const root = new THREE.Group();
  const wall = lambert(0x6a5290);
  const wood = 0x6b4630;
  root.add(
    plane(w, d, lambert(0x8a6242), [x, y + 0.01, z]).rotateX(-Math.PI / 2),
    plane(w, d, lambert(0x7a5f9c), [x, y + h, z]).rotateX(Math.PI / 2),
    plane(w, h, wall, [x, y + h / 2, z - d / 2]),
    plane(w, h, wall, [x, y + h / 2, z + d / 2], Math.PI),
    plane(d, h, wall, [x - w / 2, y + h / 2, z], Math.PI / 2),
    plane(d, h, wall, [x + w / 2, y + h / 2, z], -Math.PI / 2),
    plane(6, 0.8, lettering('Card Shop', 768, 102), [x, y + h - 0.45, z - d / 2 + 0.06]),
    // The way out
    plane(2.4, 3, new THREE.MeshBasicMaterial({ color: 0xcfe9f5 }), [x, y + 1.5, z + d / 2 - 0.05], Math.PI),
    plane(2.4, 0.5, lettering('To the parking lot', 480, 100), [x, y + 3.3, z + d / 2 - 0.06], Math.PI),
    block(COUNTER.x, y, COUNTER.z, 5, 1.1, 1.2, wood),
    block(COUNTER.x + 1.2, y + 1.1, COUNTER.z, 0.7, 0.45, 0.5, 0x2b2b33),
    block(STAND.x, y, STAND.z, 1.8, 0.9, 1.8, wood)
  );
  const mat = new THREE.Mesh(
    new THREE.CircleGeometry(ROOM_EXIT.r, 28).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xffb454 })
  );
  mat.position.set(ROOM_EXIT.x, y + 0.03, ROOM_EXIT.z);
  const rug = new THREE.Mesh(new THREE.CircleGeometry(3.4, 40).rotateX(-Math.PI / 2), lambert(0x8d2f4a));
  rug.position.set(STAND.x, y + 0.02, STAND.z);

  const frame = new THREE.Mesh(
    new THREE.PlaneGeometry(CARD.width + 0.16, CARD.height + 0.16),
    new THREE.MeshBasicMaterial({ color: 0xffd34d })
  );
  frame.visible = false;
  const turning = new THREE.Group();
  turning.position.set(STAND.x, y + 2.35, STAND.z);
  root.add(mat, rug, frame, turning);

  let shelf: ShelfCard[] = [];
  loadCards().then(
    (cards) => {
      const slots = cardSlots(cards.length);
      shelf = slots.map((slot, i) => ({ card: cards[i]!, slot }));
      for (let i = 0; i < slots.length; i += PER_SHEET) {
        root.add(createSheet(shelf.slice(i, i + PER_SHEET)));
      }
      turning.add(createTurningCard(cards[new Date().getDate() % cards.length]!));
    },
    (err: unknown) => console.error(err)
  );

  return {
    root,
    get shelf() {
      return shelf;
    },
    mark(at) {
      frame.visible = !!at;
      if (!at) return;
      // Just behind the card, so only its edge shows
      frame.position.set(at.x - Math.sin(at.yaw) * 0.03, at.y, at.z - Math.cos(at.yaw) * 0.03);
      frame.rotation.y = at.yaw;
    },
    update(time) {
      turning.rotation.y = time * 0.7;
      turning.position.y = y + 2.35 + Math.sin(time * 1.6) * 0.08;
    },
  };
}

/** The card of the day, large and readable from both sides. */
function createTurningCard(card: Card): THREE.Group {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [500, 700];
  const c = canvas.getContext('2d')!;
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const face = new THREE.MeshBasicMaterial({ map });
  const draw = (art: HTMLImageElement | null) => {
    drawCard(c, card, art, 500);
    map.needsUpdate = true;
  };
  draw(null);
  void loadArt(card).then((art) => art && draw(art));
  const group = new THREE.Group();
  const shape = [CARD.width * 1.4, CARD.height * 1.4] as const;
  group.add(plane(...shape, face, [0, 0, 0.02]), plane(...shape, face, [0, 0, -0.02], Math.PI));
  return group;
}
