/**
 * The shape of the wave, without graphics. It breaks along x for ever, and
 * everything is measured from the curl, the point where it is breaking now:
 *
 *   d  metres ahead of the curl, along the wave. Behind it is white water.
 *   u  place on the face: 0 at the bottom, 1 at the lip.
 *   y  up, z towards the shore. The lip is at z = 0.
 */

/** How fast the curl runs along the wave, m/s. GUESS, tuned by playing. */
export const PEEL = 9;
const LIP_GRAVITY = 9.8;
const LIP_THROW = 4.6;
const LIP_RISE = 0.5;

export interface Section {
  /** How far ahead of the curl the lip throws over, in metres. */
  readonly hollow: number;
  readonly height: number;
}

export interface Slice {
  readonly height: number;
  /** Slope at the lip, radians. Over a quarter turn it hangs over. */
  readonly steep: number;
  readonly radius: number;
  /** Length of the face from bottom to lip, metres. */
  readonly length: number;
  /** Seconds the lip has been falling: 0 where it has not thrown. */
  readonly thrown: number;
  /** Seconds the lip needs to reach the flat water. */
  readonly landing: number;
}

export interface Point {
  z: number;
  y: number;
}

export function smoothstep(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

export const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** Metres of wave between two barrels. GUESS: about 12 s apart. */
const CYCLE = 110;

/** The reef under the curl decides what kind of wave it is there. */
export function sectionAt(curl: number): Section {
  const at = ((curl % CYCLE) + CYCLE) % CYCLE;
  const barrel = smoothstep(28, 48, at) * (1 - smoothstep(82, 98, at));
  return {
    hollow: 2 + 9 * barrel,
    height: 3.7 + 0.7 * barrel + 0.25 * Math.sin(curl / 37),
  };
}

/** Seconds until the next barrel stands up, 0 while there is one. */
export function barrelIn(curl: number): number {
  const at = ((curl % CYCLE) + CYCLE) % CYCLE;
  if (at >= 38 && at <= 86) return 0;
  return (at < 38 ? 38 - at : 38 + CYCLE - at) / PEEL;
}

export function sliceAt(d: number, s: Section): Slice {
  const open = smoothstep(s.hollow, s.hollow + 34, d);
  const closed = 1 - smoothstep(-11, -3.5, d);
  const taper = 1 - 0.5 * smoothstep(s.hollow + 10, 70, d) - 0.4 * smoothstep(70, 180, d);
  const height = Math.max(0.1, s.height * taper * mix(1, 0.4, closed));
  const steep = mix(mix(1.78, 0.8, open), 0.9, closed);
  const radius = height / (1 - Math.cos(steep));
  const landing =
    (LIP_RISE + Math.sqrt(LIP_RISE * LIP_RISE + 2 * LIP_GRAVITY * height)) / LIP_GRAVITY;
  const thrown =
    landing * (1 - smoothstep(s.hollow * 0.35, s.hollow, d)) * (1 - closed);
  return { height, steep, radius, length: radius * steep, thrown, landing };
}

/** A place on the face. Below 0 is the flat water in front. */
export function facePoint(w: Slice, u: number, out: Point = { z: 0, y: 0 }): Point {
  const a = Math.max(0, u) * w.steep;
  out.z = w.radius * (Math.sin(w.steep) - Math.sin(a)) + Math.max(0, -u) * w.length;
  out.y = w.radius * (1 - Math.cos(a));
  return out;
}

/** A place on the lip, t seconds after it left the face. */
export function lipPoint(w: Slice, t: number, out: Point = { z: 0, y: 0 }): Point {
  out.z = LIP_THROW * t;
  out.y = Math.max(0, w.height + LIP_RISE * t - 0.5 * LIP_GRAVITY * t * t);
  return out;
}

/** 0 under open sky, 1 with the lip all the way down in front. */
export const cover = (w: Slice) => w.thrown / w.landing;
