/** One existing fighter that walks where it is told. It cannot fight. */
import * as THREE from 'three';
import { FEEL } from '../../../game/src/data/feel';
import { CharacterRig } from '../../../game/src/model/CharacterRig';
import { getFighterDef } from '../../../game/src/model/fighterRegistry';
import {
  advance,
  standing,
  type Point,
  type WalkMap,
} from '../map';
import { TEAM_COLOR } from './structures';

/** GUESS: body radius used for walking. */
const RADIUS = 0.6;
const TURN_RATE = 14;
/** The running clip looks right at about this speed. */
const RUN_CLIP_SPEED = 10.9;

export class Walker {
  readonly root = new THREE.Group();
  at: Point;
  private path: readonly Point[] = [];
  private facing = Math.PI * 0.75;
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

  /** Returns where it will stop, or null if there is no way. */
  goTo(target: Point): Point | null {
    const path = this.walk.findPath(
      this.at,
      target,
      RADIUS,
      standing(this.walk.map)
    );
    if (!path.length) return null;
    this.path = path;
    return path[path.length - 1]!;
  }

  get moving(): boolean {
    return this.path.length > 0;
  }

  update(dt: number): void {
    const before = this.at;
    const moved = advance(this.at, this.path, FEEL.moveSpeed * dt);
    this.at = moved.at;
    this.path = moved.path;
    const dx = this.at.x - before.x;
    const dz = this.at.z - before.z;
    if (dx || dz) {
      const turn = Math.atan2(dx, dz) - this.facing;
      const short = Math.atan2(Math.sin(turn), Math.cos(turn));
      this.facing += short * Math.min(1, TURN_RATE * dt);
    }
    this.root.position.set(this.at.x, 0, this.at.z);
    this.root.rotation.y = this.facing;
    if (!this.rig) return;
    const run = this.rig.hasClip('RunFast') ? 'RunFast' : 'Walking';
    this.rig.applyClip(
      this.moving
        ? { key: run, loop: true, timeScale: FEEL.moveSpeed / RUN_CLIP_SPEED }
        : { key: 'Idle', loop: true, timeScale: 1 }
    );
    this.rig.update(dt);
  }
}
