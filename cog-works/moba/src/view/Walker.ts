/** One existing fighter that walks where it is told. It cannot fight. */
import * as THREE from 'three';
import { FEEL } from '../../../game/src/data/feel';
import { CharacterRig } from '../../../game/src/model/CharacterRig';
import { getFighterDef } from '../../../game/src/model/fighterRegistry';
import {
  advance,
  overVoid,
  standing,
  type Point,
  type WalkMap,
} from '../map';
import { TEAM_COLOR } from './structures';

/** GUESS: body radius used for walking. */
const RADIUS = 0.6;
const TURN_RATE = 14;
const GRAVITY = 30;
/** The fall is over this far down, out of sight below the ground. */
const LOST_Y = -16;
/** The running clip looks right at about this speed. */
const RUN_CLIP_SPEED = 10.9;

export class Walker {
  readonly root = new THREE.Group();
  at: Point;
  private path: readonly Point[] = [];
  private facing = Math.PI * 0.75;
  /** Height and speed of a fall into a pit; null on solid ground. */
  private fall: { y: number; speed: number } | null = null;
  /** Called once when a fall is over. */
  onLost: () => void = () => undefined;
  private rig: CharacterRig | null = null;
  private wanted = '';
  private readonly walk: WalkMap;

  constructor(walk: WalkMap, at: Point) {
    this.walk = walk;
    this.at = at;
    // Team color under the feet, so a dark fighter stands out on dark ground
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(RADIUS, RADIUS + 0.18, 32).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: TEAM_COLOR.blue })
    );
    ring.position.y = 0.05;
    this.root.add(ring);
  }

  /** Resolves to false when a later call replaced this one. */
  async setFighter(slug: string): Promise<boolean> {
    this.wanted = slug;
    const def = getFighterDef(slug);
    if (!def) throw new Error(`Unknown fighter: ${slug}`);
    const rig = new CharacterRig(def);
    await rig.load(def, { suite: 'full', castShadow: false });
    if (this.wanted !== slug) {
      rig.dispose();
      return false;
    }
    if (this.rig) {
      this.root.remove(this.rig.root);
      this.rig.dispose();
    }
    this.rig = rig;
    this.root.add(rig.root);
    return true;
  }

  /** Stand here again after a fall or a defeat. */
  place(at: Point): void {
    this.at = at;
    this.path = [];
    this.fall = null;
  }

  /**
   * Returns where it will stop, or null if there is no way. Told to go into a
   * pit, it walks to the edge and steps in.
   */
  goTo(target: Point): Point | null {
    if (this.fall) return null;
    const path = this.walk.findPath(
      this.at,
      target,
      RADIUS,
      standing(this.walk.map)
    );
    if (!path.length) return null;
    this.path = overVoid(this.walk.map, target) ? [...path, target] : path;
    return this.path[this.path.length - 1]!;
  }

  get moving(): boolean {
    return this.path.length > 0;
  }

  update(dt: number): void {
    const before = this.at;
    // Falling, it drifts on a little
    const pace = FEEL.moveSpeed * (this.fall ? 0.3 : 1);
    const moved = advance(this.at, this.path, pace * dt);
    this.at = moved.at;
    this.path = moved.path;
    const dx = this.at.x - before.x;
    const dz = this.at.z - before.z;
    if (dx || dz) {
      const turn = Math.atan2(dx, dz) - this.facing;
      const short = Math.atan2(Math.sin(turn), Math.cos(turn));
      this.facing += short * Math.min(1, TURN_RATE * dt);
    }
    if (!this.fall && overVoid(this.walk.map, this.at)) this.fall = { y: 0, speed: 0 };
    if (this.fall) {
      this.fall.speed += GRAVITY * dt;
      this.fall.y -= this.fall.speed * dt;
    }
    this.root.position.set(this.at.x, this.fall?.y ?? 0, this.at.z);
    this.root.rotation.y = this.facing;
    this.animate(dt);
    if (this.fall && this.fall.y < LOST_Y) {
      this.path = [];
      this.fall = null;
      this.onLost();
    }
  }

  private animate(dt: number): void {
    if (!this.rig) return;
    const run = this.rig.hasClip('RunFast') ? 'RunFast' : 'Walking';
    this.rig.applyClip(
      this.fall && this.rig.hasClip('Fall')
        ? { key: 'Fall', loop: true, timeScale: 1 }
        : this.moving
        ? { key: run, loop: true, timeScale: FEEL.moveSpeed / RUN_CLIP_SPEED }
        : { key: 'Idle', loop: true, timeScale: 1 }
    );
    this.rig.update(dt);
  }
}
