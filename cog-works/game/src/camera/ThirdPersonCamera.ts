import * as THREE from 'three';
import { lockPointer } from '../input/touchDevice';

/** Finger drag covers far fewer pixels than a mouse. */
const TOUCH_LOOK_GAIN = 2.6;

export interface ThirdPersonCameraOptions {
  distance?: number;
  minPitch?: number;
  maxPitch?: number;
  height?: number;
  /** rad per movement pixel (three PLC default 0.002) */
  sensitivity?: number;
  zoomMin?: number;
  zoomMax?: number;
}

/**
 * Barebones chase look.
 * - mousemove: yaw/pitch only
 * - update: one orbit place + lookAt
 * - forwardFlat/rightFlat reuse scratch vectors (no per-call alloc)
 */
export class ThirdPersonCamera {
  yaw = 0;
  pitch = 0.35;
  distance: number;
  height: number;
  minPitch: number;
  maxPitch: number;
  sensitivity: number;
  zoomMin: number;
  zoomMax: number;

  private readonly cam: THREE.PerspectiveCamera;
  private readonly target = new THREE.Vector3();
  private readonly _fwd = new THREE.Vector3();
  private readonly _right = new THREE.Vector3();
  private detach: (() => void) | null = null;

  constructor(camera: THREE.PerspectiveCamera, opts: ThirdPersonCameraOptions = {}) {
    this.cam = camera;
    this.distance = opts.distance ?? 9.3;
    this.height = opts.height ?? 1.55;
    this.minPitch = opts.minPitch ?? 0.1;
    this.maxPitch = opts.maxPitch ?? 1.1;
    this.sensitivity = opts.sensitivity ?? 0.002;
    this.zoomMin = opts.zoomMin ?? 3.5;
    this.zoomMax = opts.zoomMax ?? 14;
  }

  /** Scratch — copy immediately if you need to keep the value. */
  get forwardFlat(): THREE.Vector3 {
    return this._fwd
      .set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw))
      .normalize();
  }

  /** Scratch — copy immediately if you need to keep the value. */
  get rightFlat(): THREE.Vector3 {
    return this._right
      .set(Math.cos(this.yaw), 0, -Math.sin(this.yaw))
      .normalize();
  }

  attachLook(dom: HTMLElement): () => void {
    const onMove = (e: MouseEvent): void => {
      if (document.pointerLockElement !== dom) return;
      this.yaw -= e.movementX * this.sensitivity;
      this.pitch = Math.max(
        this.minPitch,
        Math.min(this.maxPitch, this.pitch - e.movementY * this.sensitivity)
      );
    };

    const onWheel = (e: WheelEvent): void => {
      if (document.pointerLockElement !== dom) return;
      e.preventDefault();
      this.distance = Math.max(
        this.zoomMin,
        Math.min(this.zoomMax, this.distance + Math.sign(e.deltaY) * 0.55)
      );
    };

    const onClick = (): void => {
      if (document.pointerLockElement !== dom) lockPointer(dom);
    };

    // Touch look: one finger drag on the canvas. Drag up = look up.
    let lookId: number | null = null;
    let lastX = 0;
    let lastY = 0;
    const onTouchDown = (e: PointerEvent): void => {
      if (e.pointerType === 'mouse' || lookId != null) return;
      lookId = e.pointerId;
      lastX = e.clientX;
      lastY = e.clientY;
      dom.setPointerCapture(lookId);
    };
    const onTouchMove = (e: PointerEvent): void => {
      if (e.pointerId !== lookId) return;
      const k = this.sensitivity * TOUCH_LOOK_GAIN;
      this.applyTurnInput((e.clientX - lastX) * k, (lastY - e.clientY) * k, 1);
      lastX = e.clientX;
      lastY = e.clientY;
    };
    const onTouchEnd = (e: PointerEvent): void => {
      if (e.pointerId === lookId) lookId = null;
    };

    document.addEventListener('mousemove', onMove);
    dom.addEventListener('wheel', onWheel, { passive: false });
    dom.addEventListener('click', onClick);
    dom.addEventListener('pointerdown', onTouchDown);
    dom.addEventListener('pointermove', onTouchMove);
    dom.addEventListener('pointerup', onTouchEnd);
    dom.addEventListener('pointercancel', onTouchEnd);

    this.detach = () => {
      document.removeEventListener('mousemove', onMove);
      dom.removeEventListener('wheel', onWheel);
      dom.removeEventListener('click', onClick);
      dom.removeEventListener('pointerdown', onTouchDown);
      dom.removeEventListener('pointermove', onTouchMove);
      dom.removeEventListener('pointerup', onTouchEnd);
      dom.removeEventListener('pointercancel', onTouchEnd);
    };
    return this.detach;
  }

  applyTurnInput(yawRate: number, pitchRate: number, dt: number): void {
    if (yawRate === 0 && pitchRate === 0) return;
    this.yaw -= yawRate * dt;
    this.pitch = Math.max(
      this.minPitch,
      Math.min(this.maxPitch, this.pitch - pitchRate * dt)
    );
  }

  shake(_a?: number, _d?: number): void {
    /* off */
  }

  update(targetPos: THREE.Vector3, _dt?: number): void {
    const tx = targetPos.x;
    const ty = targetPos.y + this.height;
    const tz = targetPos.z;
    this.target.set(tx, ty, tz);

    const cp = Math.cos(this.pitch);
    const sp = Math.sin(this.pitch);
    const d = this.distance;
    this.cam.position.set(
      tx + Math.sin(this.yaw) * d * cp,
      ty + sp * d,
      tz + Math.cos(this.yaw) * d * cp
    );
    this.cam.lookAt(this.target);
  }

  dispose(): void {
    this.detach?.();
    this.detach = null;
  }
}
