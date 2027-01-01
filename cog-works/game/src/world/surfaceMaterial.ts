/**
 * Arena floor and wall material.
 *
 * Textures are projected from world position, so they keep one scale on every
 * slab, ramp and wall, whatever the mesh UVs are. Floors mix three surfaces in
 * patches; walls mix two. Relief comes from the textures' own light and dark.
 *
 * Until every texture has loaded the surface is plain grey: an unloaded map
 * samples black.
 */
import * as THREE from 'three';
import { STORY_RISE } from '../dungeonHy5/config';
import type { MapPalette, SurfaceKind } from './mapPalette';

export type LoadAlbedo = (url: string | undefined) => THREE.Texture | null;

const LOADING_GREY: Record<SurfaceKind, number> = {
  floor: 0x9a9a92,
  wall: 0x8a8070,
  cliff: 0x8a8880,
};

/** Least light a surface gives off, so unlit faces never go black. */
const GLOW: Record<SurfaceKind, number> = {
  floor: 0x2c2f2c,
  wall: 0x2c2a28,
  cliff: 0x2c2a28,
};

/** True when the texture has pixels (not a pending TextureLoader stub). */
export function textureImageReady(t: THREE.Texture | null | undefined): boolean {
  const img = t?.image as
    | { width?: number; data?: ArrayLike<number> }
    | null
    | undefined;
  return !!img && ((img.width ?? 0) > 0 || (img.data?.length ?? 0) > 0);
}

type Waiter = () => void;

/** Called by the texture loader once `tex` has pixels. */
export function notifyTextureReady(tex: THREE.Texture): void {
  const waiters = (tex.userData.readyWaiters as Waiter[] | undefined) ?? [];
  tex.userData.readyWaiters = [];
  for (const w of waiters) w();
}

function whenAllReady(textures: readonly THREE.Texture[], run: Waiter): void {
  const check = () => {
    const pending = textures.find((t) => !textureImageReady(t));
    if (!pending) {
      run();
      return;
    }
    const list = (pending.userData.readyWaiters as Waiter[] | undefined) ?? [];
    list.push(check);
    pending.userData.readyWaiters = list;
  };
  check();
}

const VERT_PARS = /* glsl */ `
#include <common>
varying vec3 vSurfPos;
`;

const VERT_MAIN = /* glsl */ `
#include <begin_vertex>
vSurfPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
`;

const FRAG_PARS = /* glsl */ `
#include <common>
uniform sampler2D uSurfA;
uniform sampler2D uSurfB;
uniform sampler2D uSurfC;
uniform vec3 uSurfScale;
uniform float uSurfReady;
varying vec3 vSurfPos;
float surfHeight = 0.0;
bool surfRim = false;

float surfHash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

float surfNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(surfHash(i), surfHash(i + vec2(1.0, 0.0)), f.x),
    mix(surfHash(i + vec2(0.0, 1.0)), surfHash(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

float surfLum(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }

// Lay b over a where the mask is high; b fills the low parts of a first
vec3 surfOver(vec3 a, vec3 b, float mask) {
  float lift = (surfLum(b) - surfLum(a)) * 0.35;
  return mix(a, b, smoothstep(0.42, 0.58, mask + lift));
}

// Flat position on the surface: plan on floors, along-and-up on walls. Walls
// use the nearest of eight directions, so a texture is stretched 8% at most.
vec2 surfPlane(vec3 p, vec3 n) {
  if (abs(n.y) > 0.6) return p.xz;
  float a = floor(atan(n.z, n.x) / 0.7853982 + 0.5) * 0.7853982;
  return vec2(dot(p.xz, vec2(-sin(a), cos(a))), p.y);
}
`;

const FRAG_COLOR = /* glsl */ `
#include <map_fragment>
{
  vec3 n = normalize(cross(dFdx(vSurfPos), dFdy(vSurfPos)));
#ifdef SURF_STORY
  // Where two slabs overlap, the top of one's side shows through the other as a
  // hairline. Shade that rim as floor so it cannot be seen.
  surfRim = abs(n.y) < 0.6 && mod(vSurfPos.y + 0.04, SURF_STORY) < 0.05;
  if (surfRim) n = vec3(0.0, 1.0, 0.0);
#endif
  vec2 uv = surfPlane(vSurfPos, n);
  float patchA = surfNoise(uv * 0.13 + 7.3) * 0.7 + surfNoise(uv * 0.41) * 0.3;
  float patchB = surfNoise(uv * 0.09 + 41.7) * 0.7 + surfNoise(uv * 0.53 + 3.1) * 0.3;
  float broad = surfNoise(vSurfPos.xz * 0.05 + vSurfPos.y * 0.07);
  vec3 col = texture2D(uSurfA, uv * uSurfScale.x).rgb;
  col = surfOver(col, texture2D(uSurfB, uv * uSurfScale.y).rgb, patchA - SURF_COVER_B);
#ifdef SURF_THREE
  // Turned, so its repeat never lines up with the others
  vec2 uvC = mat2(0.8, 0.6, -0.6, 0.8) * uv;
  col = surfOver(col, texture2D(uSurfC, uvC * uSurfScale.z).rgb, patchB - SURF_COVER_C);
#endif
  surfHeight = surfLum(col) * uSurfReady;
  col *= 0.86 + 0.28 * broad;
  diffuseColor.rgb = mix(diffuseColor.rgb, col, uSurfReady);
}
`;

const FRAG_NORMAL = /* glsl */ `
#include <normal_fragment_maps>
if (surfRim) {
  normal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
} else {
  // Relief from brightness; fades out before it can shimmer in the distance
  vec3 px = dFdx(-vViewPosition);
  vec3 py = dFdy(-vViewPosition);
  vec3 rx = cross(py, normal);
  vec3 ry = cross(normal, px);
  float det = dot(px, rx);
  float relief = SURF_RELIEF * (1.0 - smoothstep(8.0, 30.0, length(vViewPosition)));
  vec3 grad = sign(det) * (dFdx(surfHeight) * rx + dFdy(surfHeight) * ry) * relief;
  normal = normalize(abs(det) * normal - grad);
}
`;

/** Floor, wall or cliff material for a map theme. */
export function createSurfaceMaterial(
  loadAlbedo: LoadAlbedo,
  pal: MapPalette,
  kind: SurfaceKind
): THREE.MeshLambertMaterial {
  const layers = pal.surfaces[kind];
  const textures: THREE.Texture[] = [];
  for (const layer of layers) {
    const t = loadAlbedo(layer.url);
    if (!t) continue;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    // Floors are seen at a low angle; without this they blur a few meters out
    t.anisotropy = 8;
    textures.push(t);
  }

  const mat = new THREE.MeshLambertMaterial({
    color: LOADING_GREY[kind],
    emissive: GLOW[kind],
    emissiveIntensity: 1,
    side: THREE.DoubleSide,
    fog: true,
  });
  mat.name = `surface-${kind}`;
  if (textures.length < layers.length) return mat;

  const scale = (i: number) => 1 / (layers[i] ?? layers[0]!).sizeM;
  const ready = { value: 0 };
  whenAllReady(textures, () => {
    ready.value = 1;
  });

  mat.defines = {
    ...mat.defines,
    SURF_COVER_B: '0.1',
    SURF_COVER_C: '0.14',
    SURF_RELIEF: kind === 'floor' ? '0.025' : '0.035',
    ...(kind === 'floor' ? { SURF_STORY: STORY_RISE.toFixed(4) } : {}),
    ...(textures.length > 2 ? { SURF_THREE: '' } : {}),
  };
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uSurfA = { value: textures[0] };
    shader.uniforms.uSurfB = { value: textures[1] ?? textures[0] };
    shader.uniforms.uSurfC = { value: textures[2] ?? textures[0] };
    shader.uniforms.uSurfScale = {
      value: new THREE.Vector3(scale(0), scale(1), scale(2)),
    };
    shader.uniforms.uSurfReady = ready;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', VERT_PARS)
      .replace('#include <begin_vertex>', VERT_MAIN);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', FRAG_PARS)
      .replace('#include <map_fragment>', FRAG_COLOR)
      .replace('#include <normal_fragment_maps>', FRAG_NORMAL);
  };
  mat.customProgramCacheKey = () => 'arena-surface-v1';
  return mat;
}
