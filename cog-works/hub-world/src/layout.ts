/**
 * The city, as plain data: an island in the void with a grid of streets.
 * Meters, y up. Streets are at y = 0.
 *
 * DESIGN GUESSES: every size, place and count here. Nobody has play-tested them.
 */

/** A box standing on the ground. With `rise`, its top is a slope. */
export interface Solid {
  readonly x: number;
  readonly z: number;
  /** Half sizes. */
  readonly hx: number;
  readonly hz: number;
  /** Height of the top, or of the slope's high end. */
  readonly top: number;
  /** The direction in which the slope climbs, from 0 to `top`. */
  readonly rise?: '+x' | '-x' | '+z' | '-z';
}

export interface JumpPad {
  readonly x: number;
  readonly z: number;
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

export interface City {
  /** The ground runs from -half to +half on x and z. Beyond it is void. */
  readonly half: number;
  readonly streetWidth: number;
  /** Centers of the streets, on both axes. */
  readonly streets: readonly number[];
  readonly buildings: readonly Solid[];
  readonly ramps: readonly Solid[];
  readonly pads: readonly JumpPad[];
  /** Where each car waits. */
  readonly cars: readonly Place[];
  /** Places to drop in, all in the open. */
  readonly drops: readonly Place[];
}

const BLOCKS = 5;
const PITCH = 48;
const STREET = 14;
const HALF = (BLOCKS * PITCH + STREET) / 2;
/** Streets run between the blocks and around the outside. */
const STREETS = Array.from({ length: BLOCKS + 1 }, (_, i) => (i - BLOCKS / 2) * PITCH);

/** One letter per block, from the north-west corner: see `fill`. */
const PLAN = [
  'TLTTL',
  'TTSTT',
  'LTPTS',
  'TSTLT',
  'TTLTT',
] as const;

/** The same city for everyone: a fixed seed, not Math.random. */
function dice(seed: number): (from: number, to: number) => number {
  let s = seed;
  return (from, to) => {
    s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff;
    return from + (s / 0x7fffffff) * (to - from);
  };
}

function build(): City {
  const roll = dice(7);
  const buildings: Solid[] = [];
  const ramps: Solid[] = [];
  const pads: JumpPad[] = [];

  const fill: Record<string, (x: number, z: number) => void> = {
    // Towers: four, with alleys between them and a pad up to the lowest roof
    T(x, z) {
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
        const low = sx === 1 && sz === 1;
        buildings.push({
          x: x + sx * 8.5,
          z: z + sz * 8.5,
          hx: roll(5, 6.5),
          hz: roll(5, 6.5),
          top: low ? roll(9, 13) : roll(14, 38),
        });
      }
      pads.push({ x: x + 8.5, z: z + 16.2, r: 1.3, power: 36 });
    },
    // Low hall: a ramp to its roof, wide enough for a car
    L(x, z) {
      const top = 5;
      buildings.push({ x: x + 5, z, hx: 10, hz: 13, top });
      ramps.push({ x: x - 11, z, hx: 6, hz: 4, top, rise: '+x' });
    },
    // Stunt lot: two ramps facing each other across a gap
    S(x, z) {
      ramps.push({ x: x - 10, z, hx: 5, hz: 5, top: 3.6, rise: '+x' });
      ramps.push({ x: x + 10, z, hx: 5, hz: 5, top: 3.6, rise: '-x' });
      pads.push({ x, z: z - 12, r: 1.6, power: 30 });
      pads.push({ x, z: z + 12, r: 1.6, power: 30 });
    },
    // Plaza: open ground around a monument
    P(x, z) {
      buildings.push({ x, z, hx: 2.5, hz: 2.5, top: 1.2 });
      pads.push({ x: x - 12, z, r: 1.6, power: 44 });
      pads.push({ x: x + 12, z, r: 1.6, power: 44 });
    },
  };

  PLAN.forEach((row, r) =>
    [...row].forEach((kind, c) =>
      fill[kind]!((c - (BLOCKS - 1) / 2) * PITCH, (r - (BLOCKS - 1) / 2) * PITCH)
    )
  );

  // Visits are short, so a car waits on each corner of the plaza, nose to the
  // street. Four more stand by the curb farther out.
  const far = PITCH * 1.5;
  const side = 4.5;
  const cars: Place[] = [
    ...[[-13, 13], [13, 13], [13, -13], [-13, -13]].map(([x, z]) => ({
      x: x!,
      z: z!,
      yaw: Math.atan2(x!, z!),
    })),
    { x: far + side, z: 0, yaw: 0 },
    { x: -far - side, z: 0, yaw: Math.PI },
    { x: 0, z: far + side, yaw: Math.PI / 2 },
    { x: 0, z: -far - side, yaw: -Math.PI / 2 },
  ];
  // Looking at the plaza from its corners and sides
  const drops: Place[] = [
    [-7, 7], [7, 7], [7, -7], [-7, -7], [0, 9], [0, -9],
  ].map(([x, z]) => ({ x: x!, z: z!, yaw: Math.atan2(-x!, -z!) }));

  return {
    half: HALF,
    streetWidth: STREET,
    streets: STREETS,
    buildings,
    ramps,
    pads,
    cars,
    drops,
  };
}

export const CITY: City = build();
export const SOLIDS: readonly Solid[] = [...CITY.buildings, ...CITY.ramps];
