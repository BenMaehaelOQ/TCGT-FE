/**
 * The open world that dead players roam until they respawn. Both games use this
 * same class: they say who is visiting and how long is left, and draw `scene`
 * with `camera` in place of their own while `active`.
 *
 * It decides nothing about a match. The respawn timer stays with the game.
 */
import * as THREE from 'three';
import { ThirdPersonCamera } from '../../game/src/camera/ThirdPersonCamera';
import { BodyboardGame } from '../../bodyboard/src';
import { FEEL } from '../../game/src/data/feel';
import {
  BINDINGS,
  LOOK_PITCH_SPEED,
  LOOK_YAW_SPEED,
} from '../../game/src/input/bindings';
import type { InputMap } from '../../game/src/input/InputMap';
import { Avatar } from './Avatar';
import { Hud } from './Hud';
import { createCarView, createPlace, type PlaceView } from './placeView';
import { CardPanel } from './CardPanel';
import { CARS, DOOR, DROPS, LIP } from './layout';
import { ROOM_EXIT, ROOM_START } from './shop';
import { createShop, type ShelfCard, type ShopView } from './shopView';
import { HubLink, tabWire, type HomeGame, type Motion, type VisitorState } from './link';
import { Car, LOST_Y, Runner, clearShare, isInWhirlpool, type Spot } from './physics';

/** GUESS: how high above the ground a visitor drops in. */
const DROP_HEIGHT = 32;
/** How near a car has to be to get in. */
const REACH = 3.6;
const USE_KEY = 'KeyE';
/** How near a card has to be to look at it. */
const CARD_REACH = 4.5;
/** The camera turns behind a car unless the player looked around this recently. */
const LOOK_HOLD = 1.5;

export interface Visit {
  readonly fighter: string;
  /** Why they are here, such as "You fell". */
  readonly reason: string;
  /** Where they arrive. The big parking lot when left out. */
  readonly start?: 'lot' | 'shop' | 'barrel';
  /** Called when the player asks to go back early. Leave out to forbid it. */
  readonly onLeaveEarly?: () => void;
}

interface Other {
  readonly avatar: Avatar;
  /** Where it is drawn: glides to the last place heard. */
  readonly at: THREE.Vector3;
}

export class HubWorld {
  private readonly eye = new THREE.PerspectiveCamera(55, 1, 0.2, 4000);
  /** The game inside the whirlpool. While `active` it is drawn in place of the hub. */
  private readonly ride: BodyboardGame;
  private readonly canvas: HTMLCanvasElement;
  private readonly input: InputMap;
  private readonly home: HomeGame;
  private readonly look: ThirdPersonCamera;
  private readonly link = new HubLink(tabWire());
  private readonly hud: Hud;
  private readonly me: Avatar;
  private readonly runner = new Runner({
    speed: FEEL.moveSpeed * FEEL.sprintMult,
    jumpSpeed: FEEL.jumpSpeed,
    secondJumpSpeed: FEEL.doubleJumpSpeed,
    gravity: FEEL.gravity,
  });
  private readonly cars = CARS.map((p) => new Car(p));
  private readonly others = new Map<string, Other>();
  /** Built on the first visit, so a match that nobody loses never pays for it. */
  private built: (PlaceView & { cars: Array<ReturnType<typeof createCarView>> }) | null = null;
  /** Built on the first visit to the shop. */
  private shop: ShopView | null = null;
  private inShop = false;
  /** The card the player looks at, close enough to open. */
  private card: ShelfCard | null = null;
  private readonly panel = new CardPanel();
  private visit: Visit | null = null;
  private driving = -1;
  private time = 0;
  private looked = -Infinity;
  /** The yaw this class last left, so a mouse turn can be told apart. */
  private seenYaw = 0;
  private drop = 0;
  private detachLook: (() => void) | null = null;
  private readonly focus = new THREE.Vector3();
  private readonly onKey = (e: KeyboardEvent) => {
    if (e.repeat) return;
    if (e.code === USE_KEY) this.use();
    if (e.code === 'Enter' && this.visit?.onLeaveEarly) {
      // Enter would also press a focused button
      e.preventDefault();
      this.visit.onLeaveEarly();
    }
  };

  constructor(opts: { canvas: HTMLCanvasElement; input: InputMap; home: HomeGame }) {
    this.ride = new BodyboardGame(opts);
    this.canvas = opts.canvas;
    this.input = opts.input;
    this.home = opts.home;
    this.look = new ThirdPersonCamera(this.eye, { distance: 8.5, maxPitch: 1.3, minPitch: -0.1 });
    this.me = new Avatar(opts.home, false);
    this.hud = new Hud({
      onLeave: () => this.visit?.onLeaveEarly?.(),
      onJump: () => this.input.handleKeyDown(BINDINGS.jump),
      onUse: () => this.use(),
      onMove: (x, z) => this.input.setTouchAxis(x, z),
    });
  }

  get active(): boolean {
    return this.visit !== null;
  }

  get scene(): THREE.Scene {
    return this.ride.active ? this.ride.scene : this.build().scene;
  }

  get camera(): THREE.PerspectiveCamera {
    return this.ride.active ? this.ride.camera : this.eye;
  }

  /** Where the visitor is now, for tests and debugging. */
  get position(): Readonly<Spot> {
    return this.driving >= 0 ? this.cars[this.driving]!.at : this.runner.at;
  }

  /** Load the fighter ahead of time, so it is there when they die. */
  prepare(fighter: string): void {
    void this.me.setFighter(fighter);
    this.ride.prepare(fighter);
  }

  enter(visit: Visit): void {
    this.visit = visit;
    this.build();
    this.prepare(visit.fighter);
    this.input.clearStuck();
    this.dropIn();
    this.catchLook();
    window.addEventListener('keydown', this.onKey);
    this.hud.show(visit.reason, !!visit.onLeaveEarly);
    if (visit.start === 'shop') this.enterShop();
    if (visit.start === 'barrel') this.swallow();
  }

  leave(): void {
    if (!this.visit) return;
    if (this.ride.active) this.ride.leave();
    this.visit = null;
    this.driving = -1;
    this.panel.close();
    this.detachLook?.();
    this.detachLook = null;
    window.removeEventListener('keydown', this.onKey);
    this.input.clearStuck();
    this.hud.hide();
  }

  /** A finger dragged on the canvas, or the mouse once it is caught, looks around. */
  private catchLook(): void {
    this.detachLook = this.look.attachLook(this.canvas);
  }

  /** Into the whirlpool: the ride starts, and ends at the top of the cliff. */
  private swallow(): void {
    this.driving = -1;
    const visit = this.visit!;
    this.setInShop(false);
    this.hud.hide();
    this.detachLook?.();
    this.detachLook = null;
    this.input.clearStuck();
    this.ride.enter({
      fighter: visit.fighter,
      onExit: ({ score }) => {
        this.input.clearStuck();
        this.runner.put(LIP, LIP.y + 6);
        this.look.yaw = LIP.yaw + Math.PI;
        this.catchLook();
        this.hud.show(`You scored ${score.toLocaleString('en-US')}`, !!visit.onLeaveEarly);
      },
    });
  }

  /** Call every frame, active or not. */
  update(dt: number, secondsLeft: number): void {
    this.time += dt;
    if (!this.visit) {
      this.link.update(dt, null);
      return;
    }
    if (this.ride.active) {
      // Out of sight for the others
      this.link.update(dt, null);
      this.ride.update(dt, secondsLeft);
      return;
    }
    const world = this.build();
    world.update(this.time);
    this.turnCamera(dt);
    if (this.driving >= 0) this.drive(dt);
    else this.run(dt);
    if (this.ride.active) return;
    // Cars that were left rolling come to a stop
    this.cars.forEach((car, i) => {
      if (i !== this.driving && (car.speed || !car.grounded)) car.update(dt, 0, 0);
      if (car.at.y < LOST_Y && i !== this.driving) car.place(CARS[i]!);
    });
    this.link.update(dt, this.state());
    this.drawOthers(dt);
    this.drawMine(dt);
    this.placeCamera(dt);
    if (this.inShop) this.browse();
    this.hud.render({
      seconds: secondsLeft,
      others: this.link.others.size,
      driving: this.driving >= 0,
      use: this.card
        ? { does: this.panel.isOpen ? 'put the card back' : 'look at this card', button: this.panel.isOpen ? 'Close' : 'Look' }
        : this.carInReach() >= 0
          ? { does: 'drive this car', button: 'Drive' }
          : null,
    });
  }

  private build() {
    if (!this.built) {
      const place = createPlace();
      const cars = this.cars.map((_, i) => createCarView(i));
      place.scene.add(this.me.root);
      place.outside.add(...cars.map((c) => c.root));
      this.built = { ...place, cars };
    }
    return this.built;
  }

  private dropIn(): void {
    // Spread visitors out; who lands where does not matter to a match
    this.drop = (this.drop + 1 + Math.floor(Math.random() * 3)) % DROPS.length;
    const place = DROPS[this.drop]!;
    this.setInShop(false);
    this.driving = -1;
    this.runner.place(place, DROP_HEIGHT);
    this.look.yaw = place.yaw + Math.PI;
    this.look.pitch = 0.4;
  }

  private turnCamera(dt: number): void {
    let yaw = 0;
    let pitch = 0;
    if (this.input.isDown(BINDINGS.lookLeft)) yaw -= LOOK_YAW_SPEED;
    if (this.input.isDown(BINDINGS.lookRight)) yaw += LOOK_YAW_SPEED;
    if (this.input.isDown(BINDINGS.lookUp)) pitch -= LOOK_PITCH_SPEED;
    if (this.input.isDown(BINDINGS.lookDown)) pitch += LOOK_PITCH_SPEED;
    this.look.applyTurnInput(yaw, pitch, dt);
    if (this.look.yaw !== this.seenYaw) this.looked = this.time;
    this.seenYaw = this.look.yaw;
  }

  private run(dt: number): void {
    const axis = this.input.moveAxis();
    const { forwardFlat: f, rightFlat: r } = this.look;
    let x = f.x * -axis.z + r.x * axis.x;
    let z = f.z * -axis.z + r.z * axis.x;
    const long = Math.hypot(x, z);
    if (long > 1) {
      x /= long;
      z /= long;
    }
    this.runner.update(dt, { x, z }, this.input.consumeJumpTap());
    const { at } = this.runner;
    const near = (p: { x: number; z: number; r: number }) => Math.hypot(p.x - at.x, p.z - at.z) < p.r;
    if (this.inShop) {
      if (near(ROOM_EXIT)) this.leaveShop();
      return;
    }
    if (near(DOOR) && this.runner.grounded) this.enterShop();
    else this.checkSea(at);
  }

  private drive(dt: number): void {
    const car = this.cars[this.driving]!;
    const axis = this.input.moveAxis();
    this.input.consumeJumpTap();
    car.update(dt, -axis.z, axis.x);
    if (car.at.y < LOST_Y) {
      const { x, y, z } = car.at;
      car.place(CARS[this.driving]!);
      this.checkSea({ x, y, z });
      return;
    }
    if (this.time - this.looked > LOOK_HOLD && Math.abs(car.speed) > 3) {
      const off = car.yaw + Math.PI - this.look.yaw;
      this.look.yaw += Math.atan2(Math.sin(off), Math.cos(off)) * Math.min(1, 3.5 * dt);
      this.seenYaw = this.look.yaw;
    }
  }

  private checkSea({ x, y, z }: Spot): void {
    if (y >= LOST_Y) return;
    if (isInWhirlpool(x, z)) this.swallow();
    else this.dropIn();
  }

  private enterShop(): void {
    this.shop ??= createShop();
    this.build().scene.add(this.shop.root);
    this.setInShop(true);
    this.runner.put(ROOM_START, ROOM_START.y);
    this.look.yaw = ROOM_START.yaw + Math.PI;
    this.look.pitch = 0.15;
  }

  private leaveShop(): void {
    this.setInShop(false);
    const out = { x: DOOR.x + Math.sin(DOOR.yaw) * 3, z: DOOR.z + Math.cos(DOOR.yaw) * 3, yaw: DOOR.yaw };
    this.runner.place(out, 0);
    this.look.yaw = DOOR.yaw + Math.PI;
  }

  private setInShop(inside: boolean): void {
    this.inShop = inside;
    this.card = null;
    this.panel.close();
    this.build().setIndoors(inside);
    if (this.shop) this.shop.root.visible = inside;
  }

  /** Picks the card in the middle of the view among those within reach. */
  private browse(): void {
    const { at } = this.runner;
    let best: ShelfCard | null = null;
    let least = 0.6;
    for (const s of this.shop!.shelf) {
      if (Math.hypot(s.slot.x - at.x, s.slot.z - at.z) > CARD_REACH) continue;
      const p = this.focus.set(s.slot.x, s.slot.y, s.slot.z).project(this.eye);
      if (p.z > 1) continue;
      // Cards are seen past the player, a little above the middle
      const off = Math.hypot(p.x * this.eye.aspect, p.y - 0.15);
      if (off < least) {
        least = off;
        best = s;
      }
    }
    if (best !== this.card) this.panel.close();
    this.card = best;
    this.shop!.mark(best?.slot ?? null);
    this.shop!.update(this.time);
  }

  /** The E key: cards in the shop, cars outside. */
  private use(): void {
    if (!this.visit || this.ride.active) return;
    if (!this.inShop) this.useCar();
    else if (this.panel.isOpen) this.panel.close();
    else if (this.card) {
      // The mouse is needed for the link
      if (document.pointerLockElement) document.exitPointerLock();
      this.panel.open(this.card.card);
    }
  }

  private isTaken(car: number): boolean {
    for (const v of this.link.others.values()) if (v.car === car) return true;
    return false;
  }

  private carInReach(): number {
    if (this.driving >= 0) return -1;
    const { at } = this.runner;
    let best = -1;
    let near = REACH;
    this.cars.forEach((car, i) => {
      const d = Math.hypot(car.at.x - at.x, car.at.y - at.y, car.at.z - at.z);
      if (d < near && !this.isTaken(i)) {
        near = d;
        best = i;
      }
    });
    return best;
  }

  private useCar(): void {
    if (this.driving < 0) {
      this.driving = this.carInReach();
      return;
    }
    // Step out on the left; walls push the runner clear on the next step
    const car = this.cars[this.driving]!;
    this.driving = -1;
    const side = { x: Math.cos(car.yaw) * 1.8, z: -Math.sin(car.yaw) * 1.8 };
    this.runner.put(
      { x: car.at.x + side.x, z: car.at.z + side.z, yaw: car.yaw },
      car.at.y + 0.3
    );
  }

  private motion(): Motion {
    if (this.driving >= 0) return 'drive';
    if (!this.runner.grounded) return 'air';
    return this.runner.speed > 0.8 ? 'run' : 'idle';
  }

  private state(): VisitorState {
    const { x, y, z } = this.position;
    const yaw = this.driving >= 0 ? this.cars[this.driving]!.yaw : this.runner.yaw;
    return {
      from: this.home,
      fighter: this.visit!.fighter,
      x, y, z, yaw,
      motion: this.motion(),
      car: this.driving,
    };
  }

  private drawMine(dt: number): void {
    const views = this.built!.cars;
    this.cars.forEach((car, i) => {
      if (this.isTaken(i)) return;
      const view = views[i]!;
      view.root.position.set(car.at.x, car.at.y, car.at.z);
      view.root.rotation.y = car.yaw;
      view.tilt.rotation.x = -car.pitch;
    });
    const s = this.state();
    this.me.root.position.set(s.x, s.y + (this.driving >= 0 ? 0.75 : 0), s.z);
    this.me.root.rotation.y = s.yaw;
    this.me.animate(dt, s.motion, this.runner.speed);
  }

  private drawOthers(dt: number): void {
    const { scene, cars } = this.built!;
    for (const [id, o] of this.others) {
      if (this.link.others.has(id)) continue;
      o.avatar.dispose();
      this.others.delete(id);
    }
    for (const [id, v] of this.link.others) {
      let o = this.others.get(id);
      if (!o) {
        o = { avatar: new Avatar(v.from, true), at: new THREE.Vector3(v.x, v.y, v.z) };
        scene.add(o.avatar.root);
        this.others.set(id, o);
      }
      void o.avatar.setFighter(v.fighter);
      const before = o.at.clone();
      const goal = this.focus.set(v.x, v.y, v.z);
      // Too far to glide: they dropped in again
      if (o.at.distanceTo(goal) > 25) o.at.copy(goal);
      else o.at.lerp(goal, 1 - Math.exp(-12 * dt));
      const { root } = o.avatar;
      root.position.copy(o.at);
      const turn = v.yaw - root.rotation.y;
      root.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, 12 * dt);
      o.avatar.animate(dt, v.motion, dt > 0 ? before.distanceTo(o.at) / dt : 0);
      const ridden = cars[v.car];
      if (!ridden || v.car === this.driving) continue;
      ridden.root.position.copy(o.at);
      ridden.root.rotation.y = root.rotation.y;
      ridden.tilt.rotation.x = 0;
      root.position.y += 0.75;
      // It stays where they leave it
      this.cars[v.car]!.place({ x: v.x, z: v.z, yaw: v.yaw });
      this.cars[v.car]!.at.y = v.y;
    }
  }

  private placeCamera(dt: number): void {
    const aspect = this.canvas.clientWidth / Math.max(1, this.canvas.clientHeight);
    if (aspect !== this.eye.aspect) {
      this.eye.aspect = aspect;
      this.eye.updateProjectionMatrix();
    }
    const { x, y, z } = this.position;
    this.look.update(this.focus.set(x, y, z), dt);
    // Come closer instead of looking through a wall
    const eye = this.eye.position;
    const from = { x, y: y + this.look.height, z };
    const share = clearShare(from, eye);
    if (share < 1) eye.lerpVectors(this.focus.set(from.x, from.y, from.z), eye, Math.max(0.12, share));
  }
}
