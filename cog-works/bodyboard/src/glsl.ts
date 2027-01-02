/** Shader code shared by the sky and the water, so the sea mirrors the sky. */
import * as THREE from 'three';

/** Towards the sun, low over the sea. Kona looks west, so it sets behind the wave. */
export const SUN = new THREE.Vector3(0.42, 0.2, -1).normalize();

export const NOISE = /* glsl */ `
float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
             mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
  return 0.55 * noise(p) + 0.29 * noise(p * 2.03 + 7.1) + 0.16 * noise(p * 4.1 + 3.7);
}`;

export const SKY = /* glsl */ `
const vec3 SUN = vec3(${SUN.toArray().map((n) => n.toFixed(5)).join(', ')});
vec3 sky(vec3 dir) {
  float h = max(dir.y, 0.0);
  vec3 c = mix(vec3(1.0, 0.52, 0.2), vec3(0.95, 0.42, 0.36), smoothstep(0.0, 0.13, h));
  c = mix(c, vec3(0.36, 0.36, 0.56), smoothstep(0.08, 0.38, h));
  c = mix(c, vec3(0.07, 0.15, 0.36), smoothstep(0.3, 0.95, h));
  float s = max(dot(dir, SUN), 0.0);
  return c + vec3(1.0, 0.6, 0.22) * (0.5 * pow(s, 12.0) + 0.6 * pow(s, 180.0));
}`;
