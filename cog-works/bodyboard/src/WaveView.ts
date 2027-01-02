/** Draws the wave and the sea around it. The curl stays at x = 0. */
import * as THREE from 'three';
import { NOISE, SKY } from './glsl';
import { facePoint, lipPoint, sliceAt, smoothstep, type Section } from './wave';

/** How fast water runs up the face, as seen from the wave, m/s. */
const FLOW = 6;
const FACE_ROWS = 24;
const LIP_ROWS = 14;
const FLAT = [420, 200, 110, 65, 40, 26, 17, 11, 7, 4, 2, 0.8];
const BACK = [0, 0.5, 1.2, 2.2, 3.6, 5.5, 8, 12, 18, 30, 60, 140, 400, 1500];

function columns(): number[] {
  const out: number[] = [];
  // Close together where the lip throws, wider where little bends
  for (let d = -24; d <= 70; d += d < -7 || d > 18 ? 1.5 : 0.65) out.push(d);
  for (let d = 74, gap = 5; d < 1600; d += gap, gap *= 1.35) out.push(d);
  for (let d = -28, gap = 5; d > -900; d -= gap, gap *= 1.4) out.unshift(d);
  return out;
}

const vertexShader = /* glsl */ `
attribute float along;  // metres of water surface, towards the lip
attribute float foam;
attribute float thin;   // how much light comes through
attribute float edge;   // 1 at the tip of the thrown lip
varying vec3 vAt;
varying vec3 vNormal;
varying vec4 vWater;
void main() {
  vAt = position;
  vNormal = normal;
  vWater = vec4(along, foam, thin, edge);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const fragmentShader = /* glsl */ `
uniform float time;
uniform float curl;
varying vec3 vAt;
varying vec3 vNormal;
varying vec4 vWater;
${NOISE}
${SKY}
void main() {
  float foam = vWater.y, thin = vWater.z, edge = vWater.w;
  vec2 p = vec2(vAt.x + curl, vWater.x - time * ${FLOW.toFixed(1)});
  float dist = length(vAt - cameraPosition);
  float near = 1.0 - smoothstep(6.0, 75.0, dist);

  // Ragged tip of the lip
  float rag = 0.6 * fbm(p * vec2(2.2, 1.0)) + 0.4 * noise(p * 6.5);
  if (edge > 0.72 + 0.5 * rag) discard;

  // Ripples, stretched along the way the water runs
  vec2 q = p * vec2(1.5, 0.42);
  float e = 0.12;
  float n0 = fbm(q), nx = fbm(q + vec2(e, 0)), ny = fbm(q + vec2(0, e));
  vec2 slope = vec2(nx - n0, ny - n0) / e * mix(0.03, 0.26, near * near);
  vec3 view = normalize(cameraPosition - vAt);
  vec3 n = normalize(vNormal);
  if (dot(n, view) < 0.0) n = -n;
  vec3 side = vec3(1, 0, 0);
  vec3 up = normalize(cross(n, side));
  n = normalize(n - side * slope.x - up * slope.y);

  // Deep blue at the foot, glassy green where the sun comes through
  vec3 deep = vec3(0.004, 0.045, 0.075);
  vec3 body = vec3(0.01, 0.20, 0.22);
  vec3 lit = vec3(0.10, 0.62, 0.46);
  vec3 color = mix(deep, body, smoothstep(0.0, 0.55, thin));
  color = mix(color, lit, smoothstep(0.45, 1.05, thin + 0.22 * (n0 - 0.5)));
  float through = pow(max(dot(-view, SUN), 0.0), 3.0);
  color += vec3(0.75, 0.62, 0.22) * through * thin * 0.55;

  float fresnel = 0.03 + 0.97 * pow(1.0 - max(dot(n, view), 0.0), 5.0);
  vec3 mirror = reflect(-view, n);
  mirror.y = abs(mirror.y);
  color = mix(color, sky(mirror), min(fresnel, 0.75));
  color += vec3(1.0, 0.7, 0.35) * pow(max(dot(mirror, SUN), 0.0), 220.0) * near;

  // Lines of old foam drawn up the face, and white water behind the curl
  float web = abs(fbm(p * vec2(0.55, 0.2) + n0 * 0.7) - 0.5);
  float lines = (1.0 - smoothstep(0.0, 0.045, web)) * 0.5 * near * smoothstep(0.4, 0.62, fbm(p * 0.13));
  float lump = 0.55 * fbm(p * 1.3 + vec2(0.0, time * 1.5)) + 0.45 * fbm(p * 4.3);
  float white = clamp(lines + smoothstep(0.75 - foam, 1.05 - foam * 0.75, lump + 0.25 * foam), 0.0, 1.0);
  vec3 froth = mix(vec3(0.34, 0.40, 0.52), vec3(1.0, 0.90, 0.80), smoothstep(0.3, 0.62, lump));
  color = mix(color, froth, white);

  color = mix(color, sky(normalize(vec3(-view.x, 0.01, -view.z))), smoothstep(90.0, 1100.0, dist) * 0.9);
  gl_FragColor = vec4(color, 1.0);
  #include <colorspace_fragment>
}`;

/** A sheet of points that is bent into shape every frame. */
class Sheet {
  readonly geometry = new THREE.BufferGeometry();
  private readonly at: THREE.BufferAttribute;
  private readonly extra: Record<'along' | 'foam' | 'thin' | 'edge', THREE.BufferAttribute>;

  constructor(cols: number, rows: number) {
    const attribute = (size: number) => {
      const a = new THREE.BufferAttribute(new Float32Array(cols * rows * size), size);
      a.setUsage(THREE.DynamicDrawUsage);
      return a;
    };
    this.at = attribute(3);
    this.extra = { along: attribute(1), foam: attribute(1), thin: attribute(1), edge: attribute(1) };
    this.geometry.setAttribute('position', this.at);
    for (const [name, a] of Object.entries(this.extra)) this.geometry.setAttribute(name, a);
    const index: number[] = [];
    for (let c = 0; c + 1 < cols; c++) {
      for (let r = 0; r + 1 < rows; r++) {
        const i = c * rows + r;
        index.push(i, i + rows, i + 1, i + 1, i + rows, i + rows + 1);
      }
    }
    this.geometry.setIndex(index);
  }

  put(i: number, x: number, y: number, z: number, along: number, foam: number, thin: number, edge: number): void {
    this.at.setXYZ(i, x, y, z);
    this.extra.along.setX(i, along);
    this.extra.foam.setX(i, foam);
    this.extra.thin.setX(i, thin);
    this.extra.edge.setX(i, edge);
  }

  done(): void {
    this.at.needsUpdate = true;
    for (const a of Object.values(this.extra)) a.needsUpdate = true;
    this.geometry.computeVertexNormals();
  }
}

export class WaveView {
  readonly root = new THREE.Group();
  private readonly cols = columns();
  private readonly front = new Sheet(this.cols.length, FLAT.length + FACE_ROWS + LIP_ROWS);
  private readonly back = new Sheet(this.cols.length, BACK.length);
  private readonly material = new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    side: THREE.DoubleSide,
    uniforms: { time: { value: 0 }, curl: { value: 0 } },
  });

  constructor() {
    for (const sheet of [this.front, this.back]) {
      const mesh = new THREE.Mesh(sheet.geometry, this.material);
      mesh.frustumCulled = false;
      this.root.add(mesh);
    }
  }

  update(time: number, curl: number, section: Section): void {
    this.material.uniforms.time!.value = time;
    this.material.uniforms.curl!.value = curl;
    const p = { z: 0, y: 0 };
    let f = 0;
    let b = 0;
    for (const d of this.cols) {
      const w = sliceAt(d, section);
      const broken = 1 - smoothstep(-5, -0.5, d);
      const old = broken * (1 - 0.75 * smoothstep(-10, -60, d));
      // White water heaves
      const heave = broken * (0.35 * Math.sin(d * 1.7 + time * 5) + 0.25 * Math.sin(d * 3.1 - time * 7));
      const foot = facePoint(w, 0, p).z;
      for (const out of FLAT) {
        const wash = old * (1 - smoothstep(3, 45, out));
        this.front.put(f++, d, 0.12 * Math.sin(out * 0.35 + d * 0.15 + time) * Math.min(1, out / 12), foot + out, -out, wash, 0.1, 0);
      }
      for (let r = 0; r < FACE_ROWS; r++) {
        const u = r / (FACE_ROWS - 1);
        facePoint(w, u, p);
        const bump = heave * Math.sin(u * Math.PI);
        // Light only comes through a wall that stands up
        const thin = u * u * Math.min(1, w.height / 3);
        this.front.put(f++, d, p.y + bump, p.z + bump * 1.5, u * w.length, Math.max(old, 0.16 * smoothstep(0.9, 1, u)), thin, 0);
      }
      for (let r = 1; r <= LIP_ROWS; r++) {
        const share = r / LIP_ROWS;
        const t = share * w.thrown;
        lipPoint(w, t, p);
        const fallen = t / w.landing;
        const long = w.length + t * (4.6 + 2.5 * t);
        this.front.put(f++, d, p.y, p.z, long, Math.max(old, 0.12 + 0.5 * fallen * fallen), 1 - 0.45 * fallen, w.thrown > 0.02 ? share : 0);
      }
      for (const out of BACK) {
        const y = w.height * Math.exp(-((out / 9) ** 1.5)) + (out > 20 ? 0.15 * Math.sin(out + d * 0.1 + time) : 0);
        this.back.put(b++, d, y + heave * Math.exp(-out), -out, w.length + out, Math.max(old * Math.exp(-out / 14), 0.16 * Math.exp(-out * 2)), Math.exp(-out / 2) * Math.min(1, w.height / 3), 0);
      }
    }
    this.front.done();
    this.back.done();
  }

  dispose(): void {
    this.front.geometry.dispose();
    this.back.geometry.dispose();
    this.material.dispose();
  }
}
