/** The ground and walls, drawn from the same data that decides where to walk. */
import * as THREE from 'three';
import { PALETTE_FOR_WALLS, loadTexture, textureUrl } from './textures';
import { createSurfaceMaterial } from '../../../game/src/world/surfaceMaterial';
import {
  groundClearance,
  type Ground,
  type GroundKind,
  type MobaMap,
} from '../map';

const WALL_HEIGHT = 3;
/** The outline is traced this far past the map's edge, where all is wall. */
const RIM = 2;
/** Plain wall around that, so the camera never sees the void. */
const SURROUND = 300;
/** Side of the squares the wall outline is traced on, in meters. */
const TRACE = 1;
const MASK_PER_METER = 3;

export function createTerrain(map: MobaMap): THREE.Group {
  const group = new THREE.Group();
  group.add(createFloor(map), ...createWalls(map));
  return group;
}

function only(map: MobaMap, kind: GroundKind): MobaMap {
  const ground: Ground[] = map.ground.filter((g) => g.kind === kind);
  return { ...map, ground };
}

/** Red: lane, green: river, blue: base, alpha: shade beside walls. */
function createMask(map: MobaMap): THREE.DataTexture {
  const n = map.halfSize * 2 * MASK_PER_METER;
  const data = new Uint8Array(n * n * 4);
  const kinds = [only(map, 'lane'), only(map, 'river'), only(map, 'base')];
  const byte = (v: number) => Math.round(255 * Math.max(0, Math.min(1, v)));
  for (let row = 0; row < n; row++) {
    for (let col = 0; col < n; col++) {
      const x = (col + 0.5) / MASK_PER_METER - map.halfSize;
      const z = (row + 0.5) / MASK_PER_METER - map.halfSize;
      const at = (row * n + col) * 4;
      // Each kind fades in over its outer 2 m
      kinds.forEach((k, i) => {
        data[at + i] = byte(groundClearance(k, x, z) / 2);
      });
      data[at + 3] = byte(groundClearance(map, x, z) / 2);
    }
  }
  const mask = new THREE.DataTexture(data, n, n);
  mask.magFilter = mask.minFilter = THREE.LinearFilter;
  mask.needsUpdate = true;
  return mask;
}

function createFloor(map: MobaMap): THREE.Mesh {
  const size = map.halfSize * 2;
  const geometry = new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2);
  const material = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const uniforms = {
    uMask: { value: createMask(map) },
    uHalf: { value: map.halfSize },
    uJungle: { value: loadTexture(textureUrl.jungle) },
    uLane: { value: loadTexture(textureUrl.lane) },
    uRiver: { value: loadTexture(textureUrl.river) },
    uBase: { value: loadTexture(textureUrl.base) },
  };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vPlan;')
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvPlan = position.xz;'
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
varying vec2 vPlan;
uniform sampler2D uMask, uJungle, uLane, uRiver, uBase;
uniform float uHalf;
// Lay b over a; the light and dark of both decide the ragged edge
vec3 lay(vec3 a, vec3 b, float amount) {
  float lift = dot(b - a, vec3(0.33)) * 0.4;
  return mix(a, b, smoothstep(0.35, 0.65, amount + lift * (1.0 - abs(amount * 2.0 - 1.0))));
}`
      )
      .replace(
        '#include <map_fragment>',
        /* glsl */ `{
  vec4 mask = texture2D(uMask, vPlan / (2.0 * uHalf) + 0.5);
  vec3 c = texture2D(uJungle, vPlan / 7.0).rgb * vec3(0.95, 1.0, 0.75);
  // The water texture does not repeat from bottom to top, so go up it and back
  vec2 w = vPlan / 11.0;
  w.y = 0.3 + 0.4 * abs(fract(w.y * 0.9) * 2.0 - 1.0);
  c = lay(c, textureGrad(uRiver, w, dFdx(vPlan) / 11.0, dFdy(vPlan) / 11.0).rgb * vec3(0.3, 0.55, 0.72), mask.g);
  c = lay(c, texture2D(uLane, vPlan / 6.0).rgb * 1.5, mask.r);
  c = lay(c, texture2D(uBase, vPlan / 5.0).rgb * 0.95, mask.b);
  diffuseColor.rgb = c * mix(0.5, 1.0, mask.a);
}`
      );
  };
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'floor';
  return mesh;
}

/** Traces where clearance is zero and raises everything outside it. */
function createWalls(map: MobaMap): THREE.Mesh[] {
  const from = -map.halfSize - RIM;
  const n = Math.round((map.halfSize + RIM) * 2 / TRACE);
  const wall: number[] = [];
  for (let row = 0; row <= n; row++) {
    for (let col = 0; col <= n; col++) {
      // Positive inside a wall
      wall.push(-groundClearance(map, from + col * TRACE, from + row * TRACE));
    }
  }

  const top: number[] = [];
  const side: number[] = [];
  type Corner = { x: number; z: number; v: number };
  const corner = (col: number, row: number): Corner => ({
    x: from + col * TRACE,
    z: from + row * TRACE,
    v: wall[row * (n + 1) + col]!,
  });
  const crossing = (a: Corner, b: Corner): Corner => {
    const t = a.v / (a.v - b.v);
    return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, v: 0 };
  };
  const triangle = (a: Corner, b: Corner, c: Corner) => {
    const tri = [a, b, c];
    const shape: Corner[] = [];
    const cut: Corner[] = [];
    tri.forEach((p, i) => {
      const q = tri[(i + 1) % 3]!;
      if (p.v > 0) shape.push(p);
      if (p.v > 0 !== q.v > 0) {
        const m = crossing(p, q);
        shape.push(m);
        cut.push(m);
      }
    });
    for (let i = 2; i < shape.length; i++) {
      for (const p of [shape[0]!, shape[i - 1]!, shape[i]!]) {
        top.push(p.x, WALL_HEIGHT, p.z);
      }
    }
    if (cut.length === 2) {
      const [p, q] = cut as [Corner, Corner];
      side.push(p.x, 0, p.z, q.x, 0, q.z, q.x, WALL_HEIGHT, q.z);
      side.push(p.x, 0, p.z, q.x, WALL_HEIGHT, q.z, p.x, WALL_HEIGHT, p.z);
    }
  };
  for (let row = 0; row < n; row++) {
    for (let col = 0; col < n; col++) {
      const a = corner(col, row);
      const b = corner(col + 1, row);
      const c = corner(col + 1, row + 1);
      const d = corner(col, row + 1);
      triangle(a, d, c);
      triangle(a, c, b);
    }
  }

  const e = -from;
  const far = e + SURROUND;
  for (const [x0, z0, x1, z1] of [
    [-far, -far, far, -e],
    [-far, e, far, far],
    [-far, -e, -e, e],
    [e, -e, far, e],
  ] as const) {
    const h = WALL_HEIGHT;
    top.push(x0, h, z0, x0, h, z1, x1, h, z1, x0, h, z0, x1, h, z1, x1, h, z0);
  }

  const mesh = (name: string, points: number[], material: THREE.Material) => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    geometry.computeVertexNormals();
    const m = new THREE.Mesh(geometry, material);
    m.name = name;
    return m;
  };
  return [
    mesh('wall tops', top, createTopMaterial()),
    mesh('wall sides', side, createSurfaceMaterial(loadTexture, PALETTE_FOR_WALLS, 'cliff')),
  ];
}

function createTopMaterial(): THREE.Material {
  const texture = loadTexture(textureUrl.wallTop);
  const material = new THREE.MeshLambertMaterial({ color: 0xffffff });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTop = { value: texture };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vPlan;')
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvPlan = position.xz;'
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec2 vPlan;\nuniform sampler2D uTop;'
      )
      .replace(
        '#include <map_fragment>',
        'diffuseColor.rgb = texture2D(uTop, vPlan / 9.0).rgb * vec3(0.1, 0.17, 0.15);'
      );
  };
  return material;
}
