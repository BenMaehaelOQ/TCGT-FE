/** The sky, the sun and a dark lava point far down the coast. */
import * as THREE from 'three';
import { NOISE, SKY } from './glsl';

export function createSky(): THREE.Mesh {
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(1800, 48, 24),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vDir;
        ${NOISE}
        ${SKY}
        void main() {
          vec3 dir = normalize(vDir);
          vec3 c = sky(dir);
          float s = dot(dir, SUN);
          c += vec3(1.0, 0.85, 0.5) * smoothstep(0.9988, 0.9992, s);
          // Long trade-wind clouds, lit from below
          vec2 p = vec2(atan(dir.x, -dir.z) * 3.0, dir.y * 17.0);
          float cloud = smoothstep(0.52, 0.74, fbm(p + fbm(p * 1.7) * 0.9));
          cloud *= smoothstep(0.03, 0.12, dir.y) * (1.0 - smoothstep(0.35, 0.6, dir.y));
          vec3 lit = mix(vec3(0.34, 0.25, 0.38), vec3(1.0, 0.62, 0.38), pow(max(s, 0.0), 3.0));
          gl_FragColor = vec4(mix(c, lit, cloud * 0.8), 1.0);
          #include <colorspace_fragment>
        }`,
    })
  );
  sky.renderOrder = -1;
  sky.frustumCulled = false;
  return sky;
}

/** Low cliffs of black lava, in layers that fade with distance. */
export function createCoast(): THREE.Group {
  const coast = new THREE.Group();
  const layers = [
    { x: 420, z: -60, long: 300, high: 26, color: 0x3a2836 },
    { x: 760, z: -230, long: 420, high: 60, color: 0x6b4250 },
  ];
  for (const [i, l] of layers.entries()) {
    const shape = new THREE.Shape();
    shape.moveTo(0, -4);
    for (let k = 0; k <= 40; k++) {
      const t = k / 40;
      // A steep step at the sea end, then a long rise inland
      const rise = Math.min(1, t * 9) * (0.35 + 0.65 * t);
      const rough = Math.sin(k * 2.3 + i) * 0.05 + Math.sin(k * 5.1) * 0.03;
      shape.lineTo(t * l.long, l.high * Math.max(0, rise + rough * Math.min(1, t * 9)));
    }
    shape.lineTo(l.long, -4);
    const mesh = new THREE.Mesh(
      new THREE.ShapeGeometry(shape),
      new THREE.MeshBasicMaterial({ color: l.color, side: THREE.DoubleSide, fog: false })
    );
    mesh.position.set(l.x, 0, l.z);
    mesh.rotation.y = -0.9;
    coast.add(mesh);
  }
  return coast;
}
