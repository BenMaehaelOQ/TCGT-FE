/** Mouse, touch and keys. A press that does not move is a click; otherwise it drags. */
import type { Point } from '../map';
import type { OverheadCamera } from './OverheadCamera';

const DRAG_PIXELS = 6;
/** Share of the screen's height crossed per second with the arrow keys. */
const KEY_SPEED = 1.1;
const KEYS: Record<string, readonly [x: number, z: number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

export interface ControlEvents {
  onWalk: (to: Point) => void;
  /** The person moved the view by hand. */
  onPan: () => void;
  onFollow: () => void;
  /** False while the person is somewhere else, such as the hub world. */
  isOn: () => boolean;
}

export function createControls(
  canvas: HTMLCanvasElement,
  view: OverheadCamera,
  events: ControlEvents
): { update: (dt: number) => void } {
  const pointers = new Map<number, { x: number; y: number }>();
  const held = new Set<string>();
  let start: { x: number; y: number } | null = null;
  let dragging = false;
  let spread = 0;

  const pick = (x: number, y: number) =>
    view.pick((x / canvas.clientWidth) * 2 - 1, 1 - (y / canvas.clientHeight) * 2);

  const pan = (dx: number, dz: number) => {
    const c = view.center;
    view.lookAt({ x: c.x + dx, z: c.z + dz });
    events.onPan();
  };

  const pinch = () => {
    const [a, b] = [...pointers.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };

  canvas.addEventListener('pointerdown', (e) => {
    if (!events.isOn()) return;
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
    dragging = pointers.size > 1;
    start = { x: e.offsetX, y: e.offsetY };
    spread = pinch();
  });

  canvas.addEventListener('pointermove', (e) => {
    const last = pointers.get(e.pointerId);
    if (!last || !start) return;
    const now = { x: e.offsetX, y: e.offsetY };
    if (pointers.size > 1) {
      pointers.set(e.pointerId, now);
      const wide = pinch();
      if (wide && spread) view.zoom(spread / wide);
      spread = wide;
      return;
    }
    if (!dragging && Math.hypot(now.x - start.x, now.y - start.y) < DRAG_PIXELS) return;
    dragging = true;
    const [from, to] = [pick(last.x, last.y), pick(now.x, now.y)];
    pointers.set(e.pointerId, now);
    if (from && to && !view.wholeMap) pan(from.x - to.x, from.z - to.z);
  });

  const end = (e: PointerEvent) => {
    if (!pointers.delete(e.pointerId)) return;
    if (e.type === 'pointerup' && !dragging && pointers.size === 0) {
      const to = pick(e.offsetX, e.offsetY);
      if (to) events.onWalk(to);
    }
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      if (events.isOn()) view.zoom(Math.exp(e.deltaY * 0.001));
    },
    { passive: false }
  );

  window.addEventListener('keydown', (e) => {
    if (!events.isOn()) return;
    if (e.code === 'Space') {
      // Space would also press a focused button
      e.preventDefault();
      events.onFollow();
    } else if (e.code in KEYS) {
      e.preventDefault();
      held.add(e.code);
    }
  });
  window.addEventListener('keyup', (e) => held.delete(e.code));
  window.addEventListener('blur', () => held.clear());

  return {
    update(dt) {
      if (!held.size || view.wholeMap) return;
      const meters = view.camera.position.y * KEY_SPEED * dt;
      let [x, z] = [0, 0];
      for (const code of held) {
        x += KEYS[code]![0];
        z += KEYS[code]![1];
      }
      pan(x * meters, z * meters);
    },
  };
}
