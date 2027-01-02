/**
 * The card shop's room, as plain data. It stands far out at sea, where nobody
 * walks, and the door in the Shopping Center leads there. Meters, as in `layout.ts`.
 */
import type { Solid } from './layout';

/** Middle of the floor, its size, and how high the ceiling is. */
export const ROOM = { x: 900, y: 30, z: 0, width: 24, depth: 16, height: 5 } as const;

const box = (x: number, z: number, width: number, depth: number, top: number): Solid => {
  const [w, d] = [width / 2, depth / 2];
  return {
    points: [x - w, z - d, x + w, z - d, x + w, z + d, x - w, z + d],
    x,
    z,
    r: Math.hypot(w, d),
    top,
  };
};

const { x: X, y: Y, z: Z, width: W, depth: D } = ROOM;
/** Nobody jumps over the walls. */
const WALL_TOP = Y + 40;

/** The counter with the till, and the stand with the turning card. */
export const COUNTER = box(X + 7.6, Z + 4.6, 5, 1.2, Y + 1.1);
export const STAND = box(X, Z - 1, 1.8, 1.8, Y + 0.9);

export const ROOM_SOLIDS: readonly Solid[] = [
  box(X, Z, W + 4, D + 4, Y),
  box(X, Z - D / 2 - 1, W + 4, 2, WALL_TOP),
  box(X, Z + D / 2 + 1, W + 4, 2, WALL_TOP),
  box(X - W / 2 - 1, Z, 2, D + 4, WALL_TOP),
  box(X + W / 2 + 1, Z, 2, D + 4, WALL_TOP),
  COUNTER,
  STAND,
];

/** Where a visitor stands on arriving, looking into the room, and the mat that leads out. */
export const ROOM_START = { x: X, y: Y, z: Z + 4.5, yaw: Math.PI } as const;
export const ROOM_EXIT = { x: X, z: Z + D / 2 - 0.9, r: 0.9 } as const;

export const CARD = { width: 1.06, height: 1.48 } as const;

export interface Slot {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** The way the card faces. */
  readonly yaw: number;
}

/** Places for `count` cards: rows along the left, the back and the right wall. There is room for 105. */
export function cardSlots(count: number): Slot[] {
  const gap = 1.3;
  const [back, side] = [Math.floor((W - 1) / gap), Math.floor((D - 3.4) / gap)];
  const columns: Array<Omit<Slot, 'y'>> = [];
  const spread = (n: number, i: number) => (i - (n - 1) / 2) * gap;
  for (let i = 0; i < side; i++) columns.push({ x: X - W / 2 + 0.1, z: Z - 1 - spread(side, i), yaw: Math.PI / 2 });
  for (let i = 0; i < back; i++) columns.push({ x: X + spread(back, i), z: Z - D / 2 + 0.1, yaw: 0 });
  for (let i = 0; i < side; i++) columns.push({ x: X + W / 2 - 0.1, z: Z - 1 + spread(side, i), yaw: -Math.PI / 2 });
  const rows = Math.min(3, Math.ceil(count / columns.length));
  const [foot, step] = rows < 3 ? [0.55, 1.75] : [0.2, 1.55];
  return Array.from({ length: Math.min(count, rows * columns.length) }, (_, i) => {
    const row = Math.floor(i / columns.length);
    return { ...columns[i % columns.length]!, y: Y + foot + step * (rows - 1 - row) + CARD.height / 2 };
  });
}
