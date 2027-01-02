/** Drops and foam, all in one pool of points. */
import * as THREE from 'three';

const MAX = 2600;

export interface Burst {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** How far apart they start, and how much their speeds differ. */
  spread: number;
  wild: number;
  size: number;
  life: number;
}

export class Spray {
  readonly points: THREE.Points;
  private readonly at = new Float32Array(MAX * 3);
  private readonly look = new Float32Array(MAX * 2);
  private readonly speed = new Float32Array(MAX * 3);
  private readonly age = new Float32Array(MAX).fill(1);
  private readonly life = new Float32Array(MAX).fill(1);
  private readonly size = new Float32Array(MAX);
  private next = 0;
  private readonly owed = new Map<string, number>();
  private readonly uniforms = { scale: { value: 600 } };

  constructor() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.at, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('look', new THREE.BufferAttribute(this.look, 2).setUsage(THREE.DynamicDrawUsage));
    this.points = new THREE.Points(
      g,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: this.uniforms,
        vertexShader: /* glsl */ `
          attribute vec2 look;
          uniform float scale;
          varying float vAlpha;
          void main() {
            vec4 p = modelViewMatrix * vec4(position, 1.0);
            // Fade what is right in front of the lens
            vAlpha = look.y * smoothstep(0.8, 3.0, -p.z);
            gl_PointSize = min(look.x * scale / max(0.1, -p.z), 220.0);
            gl_Position = projectionMatrix * p;
          }`,
        fragmentShader: /* glsl */ `
          varying float vAlpha;
          void main() {
            vec2 c = gl_PointCoord - 0.5;
            float a = smoothstep(0.5, 0.12, length(c)) * vAlpha;
            if (a < 0.01) discard;
            gl_FragColor = vec4(mix(vec3(0.66, 0.66, 0.74), vec3(1.0, 0.92, 0.84), 0.5 - c.y), a);
            #include <colorspace_fragment>
          }`,
      })
    );
    this.points.frustumCulled = false;
  }

  /** Point sizes are in metres, so they need the view's height in pixels. */
  fit(pixels: number, fov: number): void {
    this.uniforms.scale.value = pixels / (2 * Math.tan((fov * Math.PI) / 360));
  }

  burst(count: number, b: Burst): void {
    const off = () => Math.random() * 2 - 1;
    for (let n = 0; n < count; n++) {
      const i = this.next;
      this.next = (i + 1) % MAX;
      this.at.set([b.x + off() * b.spread, b.y + off() * b.spread, b.z + off() * b.spread], i * 3);
      this.speed.set([b.vx + off() * b.wild, b.vy + off() * b.wild, b.vz + off() * b.wild], i * 3);
      this.age[i] = 0;
      this.life[i] = b.life * (0.6 + Math.random() * 0.8);
      this.size[i] = b.size * (0.5 + Math.random());
    }
  }

  /** A steady stream, the same at any frame rate. */
  stream(name: string, perSecond: number, dt: number, make: () => Burst): void {
    let owed = (this.owed.get(name) ?? 0) + perSecond * dt;
    for (; owed >= 1; owed--) this.burst(1, make());
    this.owed.set(name, owed);
  }

  /** `drift` is how fast still water moves past the curl. */
  update(dt: number, drift: number): void {
    for (let i = 0; i < MAX; i++) {
      if (this.age[i]! >= this.life[i]!) {
        this.look[i * 2 + 1] = 0;
        continue;
      }
      this.age[i]! += dt;
      const k = i * 3;
      this.speed[k + 1]! -= 9 * dt;
      // Air slows drops until they hang over the water they came from
      this.speed[k]! += (-drift - this.speed[k]!) * Math.min(1, 0.9 * dt);
      this.at[k]! += this.speed[k]! * dt;
      this.at[k + 1] = Math.max(0.05, this.at[k + 1]! + this.speed[k + 1]! * dt);
      this.at[k + 2]! += this.speed[k + 2]! * dt;
      const t = this.age[i]! / this.life[i]!;
      this.look[i * 2] = this.size[i]! * (1 + t);
      this.look[i * 2 + 1] = 0.75 * Math.max(0, 1 - t);
    }
    this.points.geometry.attributes.position!.needsUpdate = true;
    this.points.geometry.attributes.look!.needsUpdate = true;
  }

  dispose(): void {
    this.points.geometry.dispose();
    (this.points.material as THREE.Material).dispose();
  }
}
