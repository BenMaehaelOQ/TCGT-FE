/**
 * Bodyboarding on an endless breaking wave. The caller draws `scene` with
 * `camera` while `active`, and owns the clock: in the hub world that is the
 * respawn timer, so a ride can end at any moment.
 */
import * as THREE from 'three';
import { BINDINGS } from '../../game/src/input/bindings';
import type { InputMap } from '../../game/src/input/InputMap';
import { Hud } from './Hud';
import { Ride, type Controls, type RideEvent } from './Ride';
import { Rider } from './Rider';
import { Spray } from './Spray';
import { WaveView } from './WaveView';
import { SUN } from './glsl';
import { createCoast, createSky } from './skyView';
import { PEEL, barrelIn, cover, facePoint, lipPoint, mix, smoothstep } from './wave';

const TRICK_KEY = 'KeyE';
const EXIT_KEY = 'KeyQ';
const BEST_KEY = 'bodyboard-best';
/** Open combos are banked this long before the time runs out. */
const BANK_EARLY = 0.35;

export interface RideResult {
  readonly score: number;
  /** The best score on this device, this ride included. */
  readonly best: number;
}

export interface RideStart {
  readonly fighter: string;
  /** Called when the player asks to stop. Leave out to hide that button. */
  readonly onExit?: (result: RideResult) => void;
}

export class BodyboardGame {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(58, 1, 0.15, 4000);
  private readonly canvas: HTMLCanvasElement;
  private readonly input: InputMap;
  private readonly hud: Hud;
  /** Built on the first ride, so a game where nobody rides never pays for it. */
  private view: { wave: WaveView; spray: Spray; sky: THREE.Mesh; coast: THREE.Group } | null = null;
  private readonly rider = new Rider();
  private start: RideStart | null = null;
  private current = new Ride();
  private best = loadBest();
  private time = 0;
  private trickTouch = false;
  private trickTap = false;
  /** Shake of the camera after a hard landing, fading. */
  private shake = 0;
  private readonly eye = new THREE.Vector3();
  private readonly aim = new THREE.Vector3();
  private readonly at = new THREE.Vector3();
  private readonly tilt = new THREE.Quaternion();
  private readonly want = new THREE.Quaternion();
  private readonly turn = new THREE.Quaternion();
  private readonly basis = new THREE.Matrix4();
  private readonly fwd = new THREE.Vector3();
  private readonly up = new THREE.Vector3();
  private readonly side = new THREE.Vector3();
  private cut = true;

  constructor(opts: { canvas: HTMLCanvasElement; input: InputMap }) {
    this.canvas = opts.canvas;
    this.input = opts.input;
    this.hud = new Hud({
      onExit: () => this.exit(),
      onMove: (x, z) => this.input.setTouchAxis(x, z),
      onJump: (down) =>
        down ? this.input.handleKeyDown(BINDINGS.jump) : this.input.handleKeyUp(BINDINGS.jump),
      onTrick: (down) => {
        this.trickTouch = down;
        if (down) this.trickTap = true;
      },
    });
  }

  get active(): boolean {
    return this.start !== null;
  }

  /** The ride in progress, for tests and debugging. */
  get ride(): Ride {
    return this.current;
  }

  get result(): RideResult {
    const { total } = this.current.score;
    return { score: total, best: Math.max(this.best, total) };
  }

  /** Load the rider ahead of time. */
  prepare(fighter: string): void {
    void this.rider.setFighter(fighter);
  }

  enter(start: RideStart): void {
    this.leave();
    this.start = start;
    this.build();
    this.prepare(start.fighter);
    this.current = new Ride();
    this.cut = true;
    this.shake = 0;
    this.input.clearStuck();
    window.addEventListener('keydown', this.onKey);
    this.hud.show(!!start.onExit, this.best);
  }

  /** Stops at once. Tricks already landed are banked and the best score is kept. */
  leave(): void {
    if (!this.start) return;
    this.start = null;
    this.current.score.bank();
    this.best = this.result.best;
    saveBest(this.best);
    window.removeEventListener('keydown', this.onKey);
    this.trickTouch = false;
    this.trickTap = false;
    this.input.clearStuck();
    this.hud.hide();
  }

  /** Call every frame while active. Pass Infinity for no time limit. */
  update(dt: number, secondsLeft: number): void {
    if (!this.start) return;
    this.time += dt;
    const { current: ride } = this;
    const over = secondsLeft <= BANK_EARLY;
    if (over && ride.score.names.length) {
      this.hud.banked(ride.score.bank());
    }
    if (!over) ride.update(dt, this.controls());
    const { wave, spray, sky, coast } = this.build();
    for (const e of ride.takeEvents()) this.show(e);
    wave.update(this.time, ride.curl, ride.section);
    coast.position.x = -ride.curl * 0.25;
    this.placeRider(dt);
    this.throwSpray(dt, spray);
    spray.update(dt, PEEL);
    this.placeCamera(dt);
    sky.position.copy(this.camera.position);
    spray.fit(this.canvas.height, this.camera.fov);
    this.hud.render({
      ride,
      secondsLeft,
      best: this.best,
      barrelIn: barrelIn(ride.curl),
    });
  }

  dispose(): void {
    this.leave();
    this.hud.dispose();
    this.rider.dispose();
    this.view?.wave.dispose();
    this.view?.spray.dispose();
    this.view = null;
  }

  private exit(): void {
    const onExit = this.start?.onExit;
    if (!onExit) return;
    this.leave();
    onExit(this.result);
  }

  private readonly onKey = (e: KeyboardEvent) => {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === EXIT_KEY) this.exit();
    if (e.code === TRICK_KEY) this.trickTap = true;
  };

  /** Keys and arrows, or the touch stick. A tap shorter than a frame still counts. */
  private controls(): Controls {
    const axis = this.input.moveAxis();
    const held = (code: string) => (this.input.isDown(code) ? 1 : 0);
    const x = axis.x + held('ArrowRight') - held('ArrowLeft');
    const y = -axis.z + held('ArrowUp') - held('ArrowDown');
    const c = {
      x: Math.min(1, Math.max(-1, x)),
      y: Math.min(1, Math.max(-1, y)),
      jump: this.input.consumeJumpTap() || this.input.jump,
      trick: this.input.isDown(TRICK_KEY) || this.trickTouch || this.trickTap,
    };
    this.trickTap = false;
    return c;
  }

  private build() {
    if (!this.view) {
      const wave = new WaveView();
      const spray = new Spray();
      const sky = createSky();
      const coast = createCoast();
      const sun = new THREE.DirectionalLight(0xffb36b, 2.6);
      sun.position.copy(SUN).multiplyScalar(50);
      // The sun is behind the wave, so the shore side needs light of its own
      const shore = new THREE.DirectionalLight(0xdfe9ff, 2.1);
      shore.position.set(-12, 16, 24);
      this.scene.add(
        sky,
        coast,
        wave.root,
        spray.points,
        this.rider.root,
        sun,
        shore,
        new THREE.HemisphereLight(0xbcd0ff, 0x1f6f70, 1.5)
      );
      this.view = { wave, spray, sky, coast };
    }
    return this.view;
  }

  private show(e: RideEvent): void {
    const { spray } = this.build();
    const { x, y, z } = this.at;
    if (e.type === 'trick') this.hud.trick(e.name, e.points);
    if (e.type === 'bank') this.hud.banked(e.points);
    if (e.type === 'snap') {
      spray.burst(90, { x, y, z: z - 0.4, vx: -1, vy: 5, vz: -2, spread: 0.3, wild: 2.4, size: 0.16, life: 0.9 });
    }
    if (e.type === 'launch') {
      spray.burst(50, { x, y, z, vx: -2, vy: 4, vz: 0, spread: 0.3, wild: 1.8, size: 0.13, life: 0.8 });
    }
    if (e.type === 'land') {
      this.shake = 0.5;
      spray.burst(110, { x, y, z, vx: 0, vy: 3, vz: 2, spread: 0.4, wild: 3, size: 0.18, life: 0.8 });
    }
    if (e.type === 'wipeout') {
      this.shake = 1;
      this.hud.wipeout(e.why, e.lost);
      spray.burst(260, { x, y, z, vx: 0, vy: 4, vz: 1, spread: 0.7, wild: 4, size: 0.34, life: 1.2 });
    }
  }

  /** Put the board on the water, or in the air, pointing where it goes. */
  private placeRider(dt: number): void {
    const { current: ride, at, fwd, up, side } = this;
    const w = ride.slice;
    const { root } = this.rider;
    const p = facePoint(w, ride.u);
    const slope = Math.max(0, ride.u) * w.steep;
    // Up the face, and out of the water
    const climb = { y: Math.sin(slope), z: -Math.cos(slope) };
    if (ride.mode === 'air') {
      const land = facePoint(w, 0.5);
      at.set(ride.d, ride.y, land.z * smoothstep(0, 1, ride.flight));
      fwd.set(ride.speed, ride.vy * 0.45, -2 * (1 - ride.flight)).normalize();
      up.set(0, 1, 0.5);
    } else {
      at.set(ride.d, p.y, p.z);
      const a = ride.heading;
      fwd.set(Math.cos(a), climb.y * Math.sin(a), climb.z * Math.sin(a)).normalize();
      // Lean into the face
      up.set(0, -climb.z, climb.y).addScaledVector(side.set(0, climb.y, climb.z), 0.25);
    }
    side.crossVectors(up, fwd).normalize();
    up.crossVectors(fwd, side);
    this.want.setFromRotationMatrix(this.basis.makeBasis(side, up, fwd));
    if (this.cut) this.tilt.copy(this.want);
    else this.tilt.slerp(this.want, 1 - Math.exp(-(ride.mode === 'air' ? 7 : 16) * dt));
    root.position.copy(at);
    root.quaternion.copy(this.tilt);

    const limp = ride.mode === 'wipeout' ? 1 : 0;
    const full = Math.PI * 2;
    const { spin, roll, flip } = ride.turns;
    const rotate = (x: number, y: number, z: number, angle: number) => {
      if (angle) root.quaternion.multiply(this.turn.setFromAxisAngle(side.set(x, y, z), angle));
    };
    rotate(1, 0, 0, -flip.dir * ease(flip.part) * full);
    rotate(0, 1, 0, -spin.dir * ease(spin.part) * full - ease(ride.faceSpin) * full);
    rotate(0, 0, 1, roll.dir * ease(roll.part) * full);
    this.invertLook += ((ride.inverted ? 1 : 0) - this.invertLook) * (1 - Math.exp(-14 * dt));
    rotate(0, 0, 1, this.invertLook * 2.3);
    if (limp) {
      rotate(0.5, 0.3, 0.8, this.time * 9);
      root.position.y = Math.max(0.2, root.position.y) + 0.3 * Math.sin(this.time * 8);
    }
    this.rider.pose(this.time, ride.mode === 'ride' ? 0.35 : 0.8, ride.mode === 'air' ? 0.6 : ride.tuck, limp);
  }

  private invertLook = 0;

  private throwSpray(dt: number, spray: Spray): void {
    const { current: ride } = this;
    const { section, slice, mode } = ride;
    const r = Math.random;
    const { x, y, z } = this.at;
    if (mode === 'ride') {
      const hard = Math.min(1, Math.abs(ride.heading) * 0.8 + (ride.faceSpin ? 0.6 : 0.15));
      spray.stream('wake', 130 * hard + 30, dt, () => ({
        x: x - 0.55, y: y + 0.05, z, vx: -2, vy: 1.3 + 2.2 * hard, vz: 0.8, spread: 0.14, wild: 0.8 + hard, size: 0.1, life: 0.5,
      }));
    }
    // Mist off the lip, blown back by the trade wind
    spray.stream('mist', 110, dt, () => {
      const d = section.hollow + r() * 9;
      return { x: d, y: slice.height * 0.98, z: -0.1, vx: -1, vy: 1.6, vz: -2.6, spread: 0.25, wild: 0.8, size: 0.12, life: 0.8 };
    });
    // Where the lip lands
    spray.stream('splash', 190, dt, () => {
      const d = -5 + r() * (section.hollow * 0.45 + 5);
      const p = lipPoint(slice, slice.landing);
      return { x: d, y: 0.3, z: p.z + 0.4, vx: 0, vy: 4.2, vz: 1.5, spread: 0.5, wild: 1.5, size: 0.5, life: 0.9 };
    });
    // The pile behind the curl
    spray.stream('pile', 260, dt, () => ({
      x: -4 - r() * 20, y: 0.9 + r(), z: 1 + r() * 4, vx: -1, vy: 2.6, vz: 1, spread: 0.6, wild: 1.6, size: 0.75, life: 0.9,
    }));
  }

  private placeCamera(dt: number): void {
    const { current: ride, at, camera } = this;
    const { clientWidth, clientHeight } = this.canvas;
    const aspect = clientWidth / Math.max(1, clientHeight);
    // A tall screen sees less to the sides, so stand further back
    const back = Math.max(1, 1.25 / aspect);
    const inside = ride.mode === 'ride' ? smoothstep(0.25, 0.75, cover(ride.slice)) : 0;
    const air = ride.mode === 'air' ? Math.sin(Math.PI * ride.flight) : 0;
    const open = {
      x: at.x - 2.2 * back,
      y: Math.max(2, at.y * 0.55 + 1.9) + air * 0.6,
      z: Math.max(at.z, 1.5) + 7 * back + air * 1.5,
    };
    // In the barrel: behind the rider, looking out of it
    const tube = ride.slice.radius;
    const goal = this.at.clone().set(
      mix(open.x, at.x - 3.6, inside),
      mix(open.y, Math.max(1.1, at.y * 0.5 + 0.75), inside),
      mix(open.z, tube * 0.72, inside)
    );
    const see = this.at.clone().set(
      mix(at.x + 1.3, at.x + 5, inside),
      mix(at.y * 0.8 + 0.5, at.y * 0.6 + 0.65, inside),
      mix(at.z - 1, at.z * 0.5 + tube * 0.3, inside)
    );
    const k = this.cut ? 1 : 1 - Math.exp(-5.5 * dt);
    this.eye.lerp(goal, k);
    this.aim.lerp(see, this.cut ? 1 : 1 - Math.exp(-8 * dt));
    this.cut = false;
    camera.position.copy(this.eye);
    this.shake *= Math.exp(-5 * dt);
    camera.position.y += Math.sin(this.time * 47) * 0.16 * this.shake;
    camera.position.x += Math.sin(this.time * 39) * 0.1 * this.shake;
    camera.lookAt(this.aim);
    const fov = 56 + Math.max(0, ride.speed - 11) * 1.1 + inside * 14;
    camera.fov += (fov - camera.fov) * Math.min(1, 4 * dt);
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
  }
}

const ease = (t: number) => t + 0.08 * Math.sin(t * Math.PI * 2) * -1;

function loadBest(): number {
  try {
    return Number(localStorage.getItem(BEST_KEY)) || 0;
  } catch {
    return 0;
  }
}

function saveBest(score: number): void {
  try {
    localStorage.setItem(BEST_KEY, String(score));
  } catch {
    // Private windows may refuse. The best score then lasts until the page closes.
  }
}

