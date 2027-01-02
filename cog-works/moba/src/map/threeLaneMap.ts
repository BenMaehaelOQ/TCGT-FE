/**
 * The three-lane map: blue base bottom left, red base top right, as seen from
 * the overhead camera.
 *
 * Only blue's share is written down; the rest is mirrored, so the teams cannot
 * drift apart. The ground is mirrored both across the river and across the mid
 * lane. Structures are turned half a circle around the center.
 *
 * DESIGN GUESSES: nobody has play-tested any number in this file. The ones most
 * likely to change are marked GUESS.
 */
import type {
  Camp,
  Ground,
  LaneId,
  MobaMap,
  Point,
  Structure,
  TowerTier,
  VoidPit,
} from './types';

const p = (x: number, z: number): Point => ({ x, z });

/** Half a turn around the center: blue's place to red's. */
export const turn = (a: Point): Point => p(-a.x, -a.z);
/** Across the river: blue's place to red's, in the same lane. */
export const acrossRiver = (a: Point): Point => p(a.z, a.x);
/** Across the mid lane: top side to bottom side, same team. */
export const acrossMid = (a: Point): Point => p(-a.z, -a.x);

// GUESS: size. At the arena's 7.5 m/s a fighter reaches mid in about 17 s.
const HALF_SIZE = 100;

// GUESS: widths (radius is half the width).
const LANE_R = 7;
const RIVER_R = 7;
const JUNGLE_PATH_R = 3.5;
const CAMP_R = 8;
const BASE_R = 26;
const FOUNTAIN_R = 9;
const RIVER_CLEARING_R = 11;

const TOWER_R = 1.5;
const CORE_R = 3;

const BASE = p(-72, 72);
const FOUNTAIN = p(-88, 88);
const CORE = p(-76, 76);

const TOP: readonly Point[] = [
  p(-80, 66),
  p(-86, 50),
  p(-86, -66),
  p(-80, -80),
  p(-66, -86),
  p(50, -86),
  p(66, -80),
];
const MID: readonly Point[] = [p(-69, 69), p(69, -69)];
const BOT: readonly Point[] = TOP.map(acrossMid);

/** Blue's top-side jungle. GUESS: three clearings per quarter, and where. */
const CAMPS: ReadonlyArray<readonly [name: string, at: Point]> = [
  ['lane', p(-60, 26)],
  ['deep', p(-62, -18)],
  ['mid', p(-36, 3)],
];
const [LANE_CAMP, DEEP_CAMP, MID_CAMP] = CAMPS.map(([, at]) => at) as [
  Point,
  Point,
  Point,
];

/** Centers of the paths through blue's top-side jungle. */
const JUNGLE_PATHS: ReadonlyArray<readonly Point[]> = [
  // Out to the top lane, behind and in front of the inner tower
  [p(-84, 24), LANE_CAMP],
  [p(-84, -10), DEEP_CAMP],
  // Out to the mid lane, behind and in front of the outer tower
  [LANE_CAMP, p(-50, 38), p(-44, 44)],
  [MID_CAMP, p(-20, 1), p(-10, 10)],
  // Between the clearings
  [LANE_CAMP, p(-64, 4), DEEP_CAMP],
  [LANE_CAMP, p(-45, 18), MID_CAMP],
  [DEEP_CAMP, p(-50, -4), MID_CAMP],
  // Out to the river
  [DEEP_CAMP, p(-62, -34), p(-52, -50)],
  [MID_CAMP, p(-36, -14), p(-26, -26)],
];

/** A piece and its mirror images, without repeats. */
function mirrored(
  ground: Ground,
  ...ways: ReadonlyArray<(a: Point) => Point>
): Ground[] {
  return [ground, ...ways.map((w) => ({ ...ground, points: ground.points.map(w) }))];
}

const GROUND: readonly Ground[] = [
  ...mirrored({ kind: 'base', r: BASE_R, points: [BASE] }, turn),
  ...mirrored({ kind: 'base', r: FOUNTAIN_R, points: [FOUNTAIN] }, turn),
  { kind: 'lane', r: LANE_R, points: TOP },
  { kind: 'lane', r: LANE_R, points: MID },
  { kind: 'lane', r: LANE_R, points: BOT },
  { kind: 'river', r: RIVER_R, points: [p(-80, -80), p(80, 80)] },
  // GUESS: two wide spots in the river for big neutral creatures
  ...mirrored({ kind: 'river', r: RIVER_CLEARING_R, points: [p(-44, -44)] }, turn),
  ...[
    ...CAMPS.map(([, at]): Ground => ({ kind: 'jungle', r: CAMP_R, points: [at] })),
    ...JUNGLE_PATHS.map(
      (points): Ground => ({ kind: 'jungle', r: JUNGLE_PATH_R, points })
    ),
  ].flatMap((g) => mirrored(g, acrossRiver, acrossMid, turn)),
];

/**
 * GUESS: a pit on each side lane's outer edge, beside mid between its outer and
 * inner towers, and beside each end of the river, in every quarter. Each takes
 * 1.5 m of the path and the rest from the wall, so no route gets closed.
 */
const PIT_R = 3.5;
const PITS: ReadonlyArray<readonly Point[]> = [
  [p(-95, -26), p(-95, -4)],
  [p(-39.4, 26.6), p(-30.4, 17.6)],
  [p(-72.4, -59.6), p(-66.4, -53.6)],
];
const VOIDS: readonly VoidPit[] = PITS.flatMap((points) =>
  [(a: Point) => a, acrossRiver, acrossMid, turn].map((w) => ({
    r: PIT_R,
    points: points.map(w),
  }))
);

function tower(lane: LaneId | null, tier: TowerTier, at: Point, n = ''): Structure {
  return {
    id: `blue-${lane ?? 'core'}-${lane ? tier : `tower${n}`}`,
    kind: 'tower',
    team: 'blue',
    lane,
    tier,
    r: TOWER_R,
    ...at,
  };
}

/**
 * GUESS: three towers in each lane and two at the core, 11 per team. They stand
 * off the lane's center line, so creatures on the lane path walk past them.
 */
const TOP_TOWERS: ReadonlyArray<readonly [TowerTier, Point]> = [
  ['outer', p(-90, -36)],
  ['inner', p(-90, 8)],
  ['base', p(-90, 46)],
];
const MID_TOWERS: ReadonlyArray<readonly [TowerTier, Point]> = [
  ['outer', p(-23, 17)],
  ['inner', p(-39, 33)],
  ['base', p(-55, 49)],
];
const CORE_TOWER = p(-68, 58);

const BLUE_STRUCTURES: readonly Structure[] = [
  ...TOP_TOWERS.map(([tier, at]) => tower('top', tier, at)),
  ...MID_TOWERS.map(([tier, at]) => tower('mid', tier, at)),
  ...TOP_TOWERS.map(([tier, at]) => tower('bot', tier, acrossMid(at))),
  tower(null, 'core', CORE_TOWER, '1'),
  tower(null, 'core', acrossMid(CORE_TOWER), '2'),
  {
    id: 'blue-core',
    kind: 'core',
    team: 'blue',
    lane: null,
    tier: null,
    r: CORE_R,
    ...CORE,
  },
];

/** Lane names follow the screen, so blue's top lane half turns into red's bottom one. */
const TURNED_LANE: Record<LaneId, LaneId> = { top: 'bot', mid: 'mid', bot: 'top' };

function turnStructure(s: Structure): Structure {
  const lane = s.lane && TURNED_LANE[s.lane];
  return {
    ...s,
    ...turn(s),
    id: lane ? `red-${lane}-${s.tier}` : s.id.replace('blue', 'red'),
    team: 'red',
    lane,
  };
}

const CAMP_LIST: readonly Camp[] = CAMPS.flatMap(([name, at]): Camp[] => [
  { id: `blue-top-${name}`, side: 'blue', r: CAMP_R, ...at },
  { id: `blue-bot-${name}`, side: 'blue', r: CAMP_R, ...acrossMid(at) },
  { id: `red-top-${name}`, side: 'red', r: CAMP_R, ...acrossRiver(at) },
  { id: `red-bot-${name}`, side: 'red', r: CAMP_R, ...turn(at) },
]);

const BLUE_SPAWNS: readonly Point[] = [
  FOUNTAIN,
  ...[p(4, 0), p(0, -4), p(-4, 0), p(0, 4)].map((d) =>
    p(FOUNTAIN.x + d.x, FOUNTAIN.z + d.z)
  ),
];

export const THREE_LANE_MAP: MobaMap = {
  id: 'three-lane',
  version: 2,
  halfSize: HALF_SIZE,
  ground: GROUND,
  voids: VOIDS,
  structures: [...BLUE_STRUCTURES, ...BLUE_STRUCTURES.map(turnStructure)],
  camps: CAMP_LIST,
  lanes: { top: TOP, mid: MID, bot: BOT },
  spawns: { blue: BLUE_SPAWNS, red: BLUE_SPAWNS.map(turn) },
};
