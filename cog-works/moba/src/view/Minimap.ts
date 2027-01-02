/** The map from above, with the fighter and what the camera sees. */
import { groundClearance, voidDepth, type GroundKind, type MobaMap, type Point } from '../map';
import { TEAM_COLOR } from './structures';

const PIXELS = 460;
const COLOR: Record<GroundKind | 'wall', [number, number, number]> = {
  wall: [16, 27, 30],
  jungle: [62, 82, 58],
  river: [50, 100, 124],
  lane: [150, 122, 88],
  base: [122, 136, 156],
};
const PIT_COLOR: [number, number, number] = [138, 63, 224];
/** Later ones cover earlier ones, as on the ground itself. */
const LAYERS: readonly GroundKind[] = ['jungle', 'river', 'lane', 'base'];

const css = (hex: number) => `#${hex.toString(16).padStart(6, '0')}`;

export class Minimap {
  private readonly context: CanvasRenderingContext2D;
  private readonly still: HTMLCanvasElement;
  private readonly map: MobaMap;

  constructor(canvas: HTMLCanvasElement, map: MobaMap, onLook: (p: Point) => void) {
    this.map = map;
    canvas.width = canvas.height = PIXELS;
    this.context = canvas.getContext('2d')!;
    this.still = this.drawStill();
    const look = (e: PointerEvent) => {
      const box = canvas.getBoundingClientRect();
      const along = (v: number, size: number) =>
        (v / size) * 2 * map.halfSize - map.halfSize;
      onLook({
        x: along(e.clientX - box.left, box.width),
        z: along(e.clientY - box.top, box.height),
      });
    };
    canvas.addEventListener('pointerdown', (e) => {
      canvas.setPointerCapture(e.pointerId);
      look(e);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (e.buttons) look(e);
    });
  }

  private toPixel(v: number): number {
    return ((v + this.map.halfSize) / (2 * this.map.halfSize)) * PIXELS;
  }

  private drawStill(): HTMLCanvasElement {
    const { map } = this;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = PIXELS;
    const context = canvas.getContext('2d')!;
    const image = context.createImageData(PIXELS, PIXELS);
    const layers = LAYERS.map((kind) => ({
      color: COLOR[kind],
      map: { ...map, ground: map.ground.filter((g) => g.kind === kind) },
    }));
    for (let i = 0; i < PIXELS * PIXELS; i++) {
      const x = (((i % PIXELS) + 0.5) / PIXELS) * 2 * map.halfSize - map.halfSize;
      const z = ((Math.floor(i / PIXELS) + 0.5) / PIXELS) * 2 * map.halfSize - map.halfSize;
      let color = COLOR.wall;
      for (const layer of layers) {
        if (groundClearance(layer.map, x, z) > 0) color = layer.color;
      }
      if (voidDepth(map, x, z) > 0) color = PIT_COLOR;
      image.data.set([...color, 255], i * 4);
    }
    context.putImageData(image, 0, 0);
    for (const s of map.structures) {
      const half = s.kind === 'core' ? 10 : 5;
      const [x, y] = [this.toPixel(s.x), this.toPixel(s.z)];
      context.fillStyle = '#071018';
      context.fillRect(x - half - 2, y - half - 2, half * 2 + 4, half * 2 + 4);
      context.fillStyle = css(TEAM_COLOR[s.team]);
      context.fillRect(x - half, y - half, half * 2, half * 2);
    }
    return canvas;
  }

  /** `view` is the outline of what the camera sees, on the ground. */
  draw(fighter: Point, view: readonly Point[]): void {
    const { context } = this;
    context.drawImage(this.still, 0, 0);
    context.strokeStyle = '#e8e0d0';
    context.lineWidth = 2.5;
    context.beginPath();
    for (const p of view) context.lineTo(this.toPixel(p.x), this.toPixel(p.z));
    context.closePath();
    context.stroke();
    context.beginPath();
    context.arc(this.toPixel(fighter.x), this.toPixel(fighter.z), 8, 0, Math.PI * 2);
    context.fillStyle = '#ffe28a';
    context.fill();
    context.strokeStyle = '#071018';
    context.stroke();
  }
}
