/**
 * The place, as plain data: Keauhou Shopping Center in Kailua-Kona, Hawaii, and
 * the streets around it. Meters, y up, +x east, +z south. y = 0 is the sea.
 *
 * Streets, lots, buildings' outlines and the slope of the land are real and come
 * from `keauhou.json`, made by `tools/build-map.py`. What this file adds is not:
 * ramps, pads, cars, drops and the palms along the streets are DESIGN GUESSES.
 * So is the End of the World: see `CLIFF`.
 */
import data from './keauhou.json';
import { ROOM_SOLIDS } from './shop';

/** x and z by turns. */
type Flat = readonly number[];

export interface Solid {
  /** Outline from above: x and z by turns. */
  readonly points: Flat;
  /** A circle around the outline, to rule most solids out cheaply. */
  readonly x: number;
  readonly z: number;
  readonly r: number;
  readonly top: number;
  /** A sloped top: from `y0` at x0, z0 to `top` after `length` meters along dx, dz. */
  readonly slope?: {
    readonly x0: number;
    readonly z0: number;
    readonly y0: number;
    readonly dx: number;
    readonly dz: number;
    readonly length: number;
  };
}

export type BuildingKind = 'shop' | 'home';

export interface Building extends Solid {
  readonly kind: BuildingKind;
  /** Height of the level ground it stands on. */
  readonly level: number;
}

export interface JumpPad {
  readonly x: number;
  readonly z: number;
  readonly y: number;
  readonly r: number;
  /** Upward speed it gives, in m/s. */
  readonly power: number;
}

export interface Place {
  readonly x: number;
  readonly z: number;
  /** Heading: 0 faces +z, a quarter turn faces +x. */
  readonly yaw: number;
}

export interface Area {
  readonly kind: string;
  readonly points: Flat;
}

export interface Road {
  readonly kind: string;
  readonly width: number;
  readonly points: Flat;
  readonly name?: string;
}

/** The land runs from -HALF to +HALF on x and z and ends in a cliff. */
export const HALF = data.half;
export const SEA_Y = 0;
export const CREDIT = data.credit;
export const AREAS: readonly Area[] = data.areas;
/** From the big lot, beside Aliʻi Drive, to the cliff. Invented, like the cliff. */
export const TRAIL: Road = {
  kind: 'trail',
  width: 4,
  points: [
    -46, -40, -84, -44, -104, -36, -140, -19, -165, -11.5, -190, -9, -212, -13, -236, -24, -258, -37,
    -270, -40, -300, -40, -303, -40,
  ],
};
export const ROADS: readonly Road[] = [...data.roads, TRAIL];

/** Corners of the land's triangles, row by row from the north-west. */
export const LAND = {
  heights: data.heights as readonly number[],
  step: data.grid,
  /** Corners along one side. */
  side: (data.half * 2) / data.grid + 1,
};

/** Height of the land, on the same triangles that are drawn. */
export function landAt(x: number, z: number): number {
  const { heights, step, side } = LAND;
  const place = (v: number) => Math.max(0, Math.min(side - 1.000001, (v + HALF) / step));
  const [u, v] = [place(x), place(z)];
  const [col, row] = [Math.floor(u), Math.floor(v)];
  const [s, t] = [u - col, v - row];
  const i = row * side + col;
  const [nw, ne, sw, se] = [heights[i]!, heights[i + 1]!, heights[i + side]!, heights[i + side + 1]!];
  return s + t < 1
    ? nw + (ne - nw) * s + (sw - nw) * t
    : se + (sw - se) * (1 - s) + (ne - se) * (1 - t);
}

export function isInside(points: Flat, x: number, z: number): boolean {
  let inside = false;
  for (let i = 0, j = points.length - 2; i < points.length; j = i, i += 2) {
    const [ax, az, bx, bz] = [points[i]!, points[i + 1]!, points[j]!, points[j + 1]!];
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) inside = !inside;
  }
  return inside;
}

/** The place on an outline that is closest to x, z. */
export function nearestEdge(points: Flat, x: number, z: number): { x: number; z: number; d: number } {
  let best = { x, z, d: Infinity };
  for (let i = 0, j = points.length - 2; i < points.length; j = i, i += 2) {
    const [ax, az] = [points[j]!, points[j + 1]!];
    const [dx, dz] = [points[i]! - ax, points[i + 1]! - az];
    const along = ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1);
    const t = Math.max(0, Math.min(1, along));
    const [px, pz] = [ax + dx * t, az + dz * t];
    const d = Math.hypot(x - px, z - pz);
    if (d < best.d) best = { x: px, z: pz, d };
  }
  return best;
}

/** Meters from the outline, 0 inside it. */
const distanceTo = (points: Flat, x: number, z: number) =>
  isInside(points, x, z) ? 0 : nearestEdge(points, x, z).d;

function around(points: Flat): { x: number; z: number; r: number } {
  const xs = points.filter((_, i) => i % 2 === 0);
  const zs = points.filter((_, i) => i % 2 === 1);
  const x = (Math.min(...xs) + Math.max(...xs)) / 2;
  const z = (Math.min(...zs) + Math.max(...zs)) / 2;
  return { x, z, r: Math.max(...xs.map((v, i) => Math.hypot(v - x, zs[i]! - z))) };
}

export const BUILDINGS: readonly Building[] = data.buildings
  .filter((b) => b.kind !== 'canopy')
  .map((b) => ({
    kind: b.kind as BuildingKind,
    points: b.points,
    ...around(b.points),
    level: b.level,
    top: b.level + b.height,
  }));

/** A roof on posts, at the gas station. Cars and runners pass below it. */
export const CANOPIES = data.buildings
  .filter((b) => b.kind === 'canopy')
  .map((b) => ({ points: b.points as Flat, top: landAt(...center(b.points)) + 5.5 }));

function center(points: Flat): [number, number] {
  const c = around(points);
  return [c.x, c.z];
}

/** A wedge that starts at x, z and climbs along `yaw` to `top`. */
function ramp(x: number, z: number, yaw: number, length: number, width: number, top: number): Solid {
  const [dx, dz] = [Math.sin(yaw), Math.cos(yaw)];
  const [sx, sz] = [(dz * width) / 2, (-dx * width) / 2];
  const points = [
    x + sx, z + sz, x - sx, z - sz,
    x - sx + dx * length, z - sz + dz * length, x + sx + dx * length, z + sz + dz * length,
  ];
  // Sunk a little, so its foot is never a step
  const y0 = landAt(x, z) - 0.1;
  return { points, ...around(points), top, slope: { x0: x, z0: z, y0, dx, dz, length } };
}

const EAST = Math.PI / 2;
const SOUTH = 0;
const NORTH = Math.PI;

/** The long building between the two lots: cinema and drugstore. */
const LONG = BUILDINGS.reduce((a, b) => (b.kind === 'shop' && b.r > a.r ? b : a));

/** West wall of the long building at this z. */
function longWall(z: number): number {
  let x = LONG.x - LONG.r;
  while (!isInside(LONG.points, x, z)) x += 0.1;
  return x;
}

const above = (x: number, z: number, h: number) => landAt(x, z) + h;

export const RAMPS: readonly Solid[] = [
  // From the big lot onto the long building's roof
  ramp(longWall(-90) - 19, -90, EAST, 19.3, 9, LONG.top),
  // Two in the big lot that face each other across a gap
  ramp(-38, -66, NORTH, 11, 8, above(-38, -77, 3.4)),
  ramp(-38, -100, SOUTH, 11, 8, above(-38, -89, 3.4)),
  // Downhill toward the sea
  ramp(-20, -50, -EAST, 10, 8, above(-20, -50, 2.6)),
];

/** Gravity on foot, which decides how strong a pad has to be. */
const GRAVITY = 38;

/** One pad per shop building, beside its longest wall that has room for it. */
function findPads(): JumpPad[] {
  const solids = [...BUILDINGS, ...RAMPS];
  const pads: JumpPad[] = [];
  for (const b of BUILDINGS) {
    if (b.kind !== 'shop') continue;
    const walls = [];
    for (let i = 0, j = b.points.length - 2; i < b.points.length; j = i, i += 2) {
      const [ax, az, bx, bz] = [b.points[j]!, b.points[j + 1]!, b.points[i]!, b.points[i + 1]!];
      walls.push({ x: (ax + bx) / 2, z: (az + bz) / 2, dx: bx - ax, dz: bz - az, l: Math.hypot(bx - ax, bz - az) });
    }
    for (const w of walls.sort((a, c) => c.l - a.l)) {
      const spots = [1, -1].map((side) => ({
        x: w.x + ((w.dz * side) / w.l) * 2.2,
        z: w.z - ((w.dx * side) / w.l) * 2.2,
      }));
      const free = spots.find(
        (s) =>
          Math.max(Math.abs(s.x), Math.abs(s.z)) < HALF - 3 &&
          solids.every((o) => Math.hypot(o.x - s.x, o.z - s.z) > o.r + 3 || distanceTo(o.points, s.x, s.z) > 1.5)
      );
      if (!free) continue;
      const y = landAt(free.x, free.z);
      pads.push({ ...free, y, r: 1.4, power: Math.sqrt(2 * GRAVITY * (b.top - y + 4)) });
      break;
    }
  }
  return pads;
}
export const PADS: readonly JumpPad[] = findPads();

/** In the big lot and by the shops. Visits are short, so four wait at the drops. */
export const CARS: readonly Place[] = [
  { x: -50, z: -36, yaw: NORTH },
  { x: -24, z: -36, yaw: NORTH },
  { x: -50, z: -52, yaw: NORTH },
  { x: -32, z: -56, yaw: NORTH },
  { x: -50, z: 48, yaw: SOUTH },
  { x: 0, z: 172, yaw: EAST },
  { x: 52, z: -190, yaw: SOUTH },
  { x: 108, z: -118, yaw: -EAST },
];

/** At the south end of the big lot, looking at the shops. */
export const DROPS: readonly Place[] = [
  [-42, -42], [-36, -38], [-32, -44], [-44, -30], [-36, -28], [-30, -34],
].map(([x, z]) => ({ x: x!, z: z!, yaw: Math.atan2(0 - x!, 40 - z!) }));

/** The mapped trees, and palms along the named streets where there is room. */
function findTrees(): ReadonlyArray<readonly [x: number, z: number]> {
  const out: Array<readonly [number, number]> = data.trees.map((t) => [t[0]!, t[1]!] as const);
  const wide = ROADS.filter((r) => r.kind !== 'path');
  const roomy = (x: number, z: number) =>
    Math.max(Math.abs(x), Math.abs(z)) < HALF - 4 &&
    out.every((t) => Math.hypot(t[0] - x, t[1] - z) > 9) &&
    BUILDINGS.every((b) => Math.hypot(b.x - x, b.z - z) > b.r + 4 || distanceTo(b.points, x, z) > 4) &&
    wide.every((r) => {
      for (let i = 2; i < r.points.length; i += 2) {
        const part = r.points.slice(i - 2, i + 2);
        if (nearestEdge(part, x, z).d < r.width / 2 + 2) return false;
      }
      return true;
    });
  for (const r of ROADS) {
    if (r.kind !== 'road') continue;
    let walked = 0;
    for (let i = 2; i < r.points.length; i += 2) {
      const [ax, az, bx, bz] = r.points.slice(i - 2, i + 2) as [number, number, number, number];
      const l = Math.hypot(bx - ax, bz - az);
      for (; walked < l; walked += 16) {
        const t = walked / l;
        for (const side of [1, -1]) {
          const off = (side * (r.width / 2 + 3.5)) / l;
          const x = ax + (bx - ax) * t + (bz - az) * off;
          const z = az + (bz - az) * t - (bx - ax) * off;
          if (roomy(x, z)) out.push([x, z]);
        }
      }
      walked -= l;
    }
  }
  return out;
}
export const TREES = findTrees();

const TRUNKS: readonly Solid[] = TREES.map(([x, z]) => {
  const r = 0.25;
  return { points: [x - r, z - r, x + r, z - r, x + r, z + r, x - r, z + r], x, z, r: r * 1.5, top: landAt(x, z) + 7 };
});

/**
 * The End of the World, a shelf of lava that juts out past the west edge, around
 * a cove. The real one lies 2.6 km further south beside the graves of the battle
 * of Kuamoʻo. That is too far for a visit, and no place to play on, so this
 * stands in for it and copies nothing but the height, about 11 m (30 to 40 feet).
 */
const LIP_Y = 11;
const shelf = (points: Flat, top: number): Solid => ({ points, ...around(points), top });
export const CLIFF: readonly Solid[] = [
  {
    ...shelf([-270, -60, -270, -20, -300, -12, -300, -66], 21.3),
    slope: { x0: -300, z0: -40, y0: LIP_Y, dx: 1, dz: 0, length: 30 },
  },
  shelf(
    [
      -300, -66, -300, -12, -320, -5, -333, -10, -330, -18, -314, -22, -305, -30, -303, -40, -305, -50,
      -314, -57, -330, -60, -334, -70, -322, -74,
    ],
    LIP_Y
  ),
];
/** Where the path ends, looking out to sea. */
export const LIP = { x: -301, y: LIP_Y, z: -40, yaw: -EAST } as const;
/** Whoever falls into the sea this near is swallowed. */
export const WHIRLPOOL = { x: -320, z: -40, r: 17 } as const;

/** The card shop's door, in the shop wall that faces the drops in the big lot. */
function findDoor(): Place & { readonly r: number } {
  const from = { x: -36, z: -36 };
  const shops = BUILDINGS.filter((b) => b.kind === 'shop' && b !== LONG && b.z > 0);
  const near = shops
    .map((b) => nearestEdge(b.points, from.x, from.z))
    .reduce((a, b) => (b.d < a.d ? b : a));
  const yaw = Math.atan2(from.x - near.x, from.z - near.z);
  return { x: near.x + Math.sin(yaw) * 1.3, z: near.z + Math.cos(yaw) * 1.3, yaw, r: 1.2 };
}
/** Faces away from the shop. */
export const DOOR = findDoor();

/** What hides the view from the camera. */
export const WALLS: readonly Solid[] = [...BUILDINGS, ...RAMPS, ...CLIFF];
export const SOLIDS: readonly Solid[] = [...WALLS, ...TRUNKS, ...ROOM_SOLIDS];
