/** Looks down at the map from the south at a fixed angle. */
import * as THREE from 'three';
import type { Point } from '../map';

// GUESS: angle and zoom range
const TILT = THREE.MathUtils.degToRad(56);
const NEAREST = 12;
const FARTHEST = 75;
const START = 23;

export class OverheadCamera {
  readonly camera: THREE.PerspectiveCamera;
  /** The place on the ground in the middle of the screen. */
  private readonly look = new THREE.Vector3();
  private height = START;
  private whole = false;
  private readonly halfSize: number;
  private readonly ray = new THREE.Raycaster();
  private readonly ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

  constructor(camera: THREE.PerspectiveCamera, halfSize: number) {
    this.camera = camera;
    this.halfSize = halfSize;
    camera.near = 1;
    camera.far = 900;
    camera.updateProjectionMatrix();
  }

  get wholeMap(): boolean {
    return this.whole;
  }

  set wholeMap(on: boolean) {
    this.whole = on;
  }

  lookAt(p: Point): void {
    const h = this.halfSize;
    this.look.set(
      THREE.MathUtils.clamp(p.x, -h, h),
      0,
      THREE.MathUtils.clamp(p.z, -h, h)
    );
  }

  get center(): Point {
    return { x: this.look.x, z: this.look.z };
  }

  /** `factor` above 1 moves away. */
  zoom(factor: number): void {
    this.height = THREE.MathUtils.clamp(this.height * factor, NEAREST, FARTHEST);
  }

  update(): void {
    const { camera } = this;
    if (this.whole) {
      // High enough that the whole square fits the narrower side of the screen
      const t = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      const h = (this.halfSize * 1.06) / (t * Math.min(1, camera.aspect));
      camera.position.set(0, h, 0.01);
      camera.lookAt(0, 0, 0);
    } else {
      camera.position.set(
        this.look.x,
        this.height,
        this.look.z + this.height / Math.tan(TILT)
      );
      camera.lookAt(this.look);
    }
    camera.updateMatrixWorld();
  }

  /** The ground under a place on the screen (-1 to 1, y up). */
  pick(nx: number, ny: number): Point | null {
    this.ray.setFromCamera(new THREE.Vector2(nx, ny), this.camera);
    const hit = this.ray.ray.intersectPlane(this.ground, new THREE.Vector3());
    return hit && { x: hit.x, z: hit.z };
  }
}
