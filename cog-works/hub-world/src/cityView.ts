/** The city's looks. Everything is made here except the card art on the billboards. */
import * as THREE from 'three';
import { CITY, type Solid } from './layout';

const SKY_TOP = 0x160a33;
const HAZE = 0x6a3a7c;
/** One window and the wall around it, in meters. */
const WINDOW = 3.2;
const ART = [
  'fairy_fountain', 'androsphinx', 'archangel', 'awakened_shrub', 'animated_armor', 'soh',
].map((name) => `/images/card-images/thumbs/${name}.webp`);

function paint(
  w: number,
  h: number,
  draw: (c: CanvasRenderingContext2D) => void
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d')!);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** 8 by 8 windows, some lit. */
function windowsTexture(): THREE.Texture {
  return paint(512, 512, (c) => {
    c.fillStyle = '#3b3350';
    c.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 64; i++) {
      const lit = (i * 37 + ((i * i) >> 2)) % 7;
      c.fillStyle = ['#ffd58a', '#ffb765', '#8be0e6'][lit] ?? '#1c1a30';
      c.fillRect((i % 8) * 64 + 14, (i >> 3) * 64 + 12, 36, 38);
      c.fillStyle = '#00000038';
      c.fillRect((i % 8) * 64, (i >> 3) * 64 + 60, 64, 4);
    }
  });
}

/** Streets, curbs and lane marks: one picture of the whole island. */
function groundTexture(): THREE.Texture {
  const size = 2048;
  const k = size / (CITY.half * 2);
  const at = (v: number) => (v + CITY.half) * k;
  const w = CITY.streetWidth * k;
  return paint(size, size, (c) => {
    c.fillStyle = '#6d6580';
    c.fillRect(0, 0, size, size);
    c.fillStyle = '#857b98';
    for (let i = 0; i < size; i += 3 * k) {
      c.fillRect(i, 0, 1, size);
      c.fillRect(0, i, size, 1);
    }
    for (const color of ['#a79cba', '#2c2a3c'] as const) {
      const wide = color === '#2c2a3c' ? w : w + k;
      c.fillStyle = color;
      for (const s of CITY.streets) {
        c.fillRect(at(s) - wide / 2, 0, wide, size);
        c.fillRect(0, at(s) - wide / 2, size, wide);
      }
    }
    c.fillStyle = '#e9c46a';
    for (const s of CITY.streets) {
      for (let v = -CITY.half; v < CITY.half; v += 6) {
        // No marks where streets cross
        if (CITY.streets.some((o) => Math.abs(v + 1.5 - o) < CITY.streetWidth / 2 + 1)) continue;
        c.fillRect(at(s) - 1, at(v), 2, 3 * k);
        c.fillRect(at(v), at(s) - 1, 3 * k, 2);
      }
    }
  });
}

type Triple = readonly [number, number, number];

class Faces {
  private readonly position: number[] = [];
  private readonly uv: number[] = [];
  private readonly color: number[] = [];

  /** Corners run counter-clockwise from the lower left, seen from outside. */
  quad(corners: readonly [Triple, Triple, Triple, Triple], uw: number, uh: number, tint: number): void {
    const c = new THREE.Color(tint);
    const uvs = [[0, 0], [uw, 0], [uw, uh], [0, uh]] as const;
    for (const i of [0, 1, 2, 0, 2, 3]) {
      this.position.push(...corners[i]!);
      this.uv.push(...uvs[i]!);
      this.color.push(c.r, c.g, c.b);
    }
  }

  mesh(material: THREE.Material): THREE.Mesh {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.color, 3));
    g.computeVertexNormals();
    return new THREE.Mesh(g, material);
  }
}

/** Heights of a solid's corners: -x-z, +x-z, +x+z, -x+z. */
function cornerTops(s: Solid): [number, number, number, number] {
  const t = s.top;
  switch (s.rise) {
    case '+x': return [0, t, t, 0];
    case '-x': return [t, 0, 0, t];
    case '+z': return [0, 0, t, t];
    case '-z': return [t, t, 0, 0];
    default: return [t, t, t, t];
  }
}

function addSolid(sides: Faces, tops: Faces, s: Solid, tint: number, topTint: number): void {
  const [x0, x1, z0, z1] = [s.x - s.hx, s.x + s.hx, s.z - s.hz, s.z + s.hz];
  const plan = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]] as const;
  const h = cornerTops(s);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    const [a, b] = [plan[j]!, plan[i]!];
    const wide = Math.hypot(a[0] - b[0], a[1] - b[1]) / WINDOW / 8;
    sides.quad(
      [[a[0], 0, a[1]], [b[0], 0, b[1]], [b[0], h[i]!, b[1]], [a[0], h[j]!, a[1]]],
      // Whole windows only
      Math.max(1, Math.round(wide * 8)) / 8,
      Math.max(1, Math.round(s.top / WINDOW)) / 8,
      tint
    );
  }
  tops.quad(
    [
      [x0, h[3], z1], [x1, h[2], z1], [x1, h[1], z0], [x0, h[0], z0],
    ],
    s.hx / 2,
    s.hz / 2,
    topTint
  );
}

const WALL_TINTS = [0xffffff, 0xe6c6ff, 0xffcfc2, 0xc2d8ff, 0xd6ffe9];

function billboards(): THREE.Object3D[] {
  const loader = new THREE.TextureLoader();
  // On the tallest buildings, facing the plaza side
  const tall = [...CITY.buildings].sort((a, b) => b.top - a.top).slice(0, 12);
  const materials = ART.map((url) => {
    const map = loader.load(url);
    map.colorSpace = THREE.SRGBColorSpace;
    return new THREE.MeshBasicMaterial({ map, fog: false });
  });
  const frame = new THREE.MeshBasicMaterial({ color: 0x120c22 });
  return tall.map((b, i) => {
    const alongX = Math.abs(b.x) > Math.abs(b.z);
    const wide = (alongX ? b.hz : b.hx) * 1.8;
    const board = new THREE.Group();
    const art = new THREE.Mesh(
      new THREE.PlaneGeometry(wide, (wide * 250) / 480),
      materials[i % materials.length]
    );
    art.position.z = 0.16;
    board.add(
      art,
      new THREE.Mesh(new THREE.BoxGeometry(wide + 0.5, (wide * 250) / 480 + 0.5, 0.3), frame)
    );
    const side = -Math.sign(alongX ? b.x : b.z);
    const y = b.top * 0.62;
    if (alongX) {
      board.position.set(b.x + side * (b.hx + 0.15), y, b.z);
      board.rotation.y = (side * Math.PI) / 2;
    } else {
      board.position.set(b.x, y, b.z + side * (b.hz + 0.15));
      board.rotation.y = side > 0 ? 0 : Math.PI;
    }
    return board;
  });
}

function lamps(): THREE.Object3D[] {
  const off = CITY.streetWidth / 2 + 0.8;
  const places: Array<[number, number]> = [];
  for (const x of CITY.streets) {
    for (const z of CITY.streets) {
      if (Math.abs(x + off) < CITY.half && Math.abs(z + off) < CITY.half) {
        places.push([x + off, z + off]);
      }
    }
  }
  const poles = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.09, 0.12, 6, 6).translate(0, 3, 0),
    new THREE.MeshLambertMaterial({ color: 0x241d36 }),
    places.length
  );
  const heads = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.42, 12, 8).translate(0, 6.2, 0),
    new THREE.MeshBasicMaterial({ color: 0xffe0a3 }),
    places.length
  );
  const pools = new THREE.InstancedMesh(
    new THREE.CircleGeometry(7, 24).rotateX(-Math.PI / 2).translate(0, 0.03, 0),
    new THREE.MeshBasicMaterial({
      map: glowTexture(),
      color: 0xffc46b,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
    places.length
  );
  places.forEach(([x, z], i) => {
    const m = new THREE.Matrix4().makeTranslation(x, 0, z);
    for (const mesh of [poles, heads, pools]) mesh.setMatrixAt(i, m);
  });
  return [poles, heads, pools];
}

function glowTexture(): THREE.Texture {
  return paint(128, 128, (c) => {
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(1, '#000000');
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 128);
  });
}

/** Seen from inside; also closes the view below the island. */
function sky(): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(600, 32, 20),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTop: { value: new THREE.Color(SKY_TOP) },
        uHaze: { value: new THREE.Color(HAZE) },
      },
      vertexShader: /* glsl */ `varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
      fragmentShader: /* glsl */ `varying vec3 vDir;
uniform vec3 uTop, uHaze;
float hash(vec3 p) { return fract(sin(dot(p, vec3(12.99, 78.23, 37.72))) * 43758.5); }
void main() {
  vec3 d = normalize(vDir);
  float up = abs(d.y);
  vec3 c = mix(uHaze, uTop, smoothstep(0.0, 0.55, up));
  c = mix(c, vec3(1.0, 0.55, 0.42), 0.55 * exp(-up * 14.0));
  c += step(0.9975, hash(floor(d * 130.0))) * smoothstep(0.12, 0.5, up);
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}`,
    })
  );
  mesh.name = 'sky';
  return mesh;
}

export function createCity(): { scene: THREE.Scene; update: (time: number) => void } {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(HAZE);
  scene.fog = new THREE.Fog(HAZE, 90, 420);
  const sun = new THREE.DirectionalLight(0xffb08a, 2.1);
  sun.position.set(-60, 45, 30);
  scene.add(new THREE.HemisphereLight(0xc9b6ff, 0x4a3350, 1.9), sun, sky());

  const size = CITY.half * 2;
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2),
    new THREE.MeshLambertMaterial({ map: groundTexture() })
  );
  // The island's underside tapers off into the void
  const rock = new THREE.Mesh(
    new THREE.CylinderGeometry(CITY.half * Math.SQRT2, CITY.half * 0.7, 40, 4, 1, true)
      .rotateY(Math.PI / 4)
      .translate(0, -20, 0),
    new THREE.MeshLambertMaterial({ color: 0x3a2a4e, flatShading: true })
  );
  scene.add(ground, rock);

  const windows = windowsTexture();
  const walls = new Faces();
  const roofs = new Faces();
  const rampSides = new Faces();
  const rampTops = new Faces();
  CITY.buildings.forEach((b, i) => {
    // The monument is too low for windows
    if (b.top < WINDOW) addSolid(rampSides, roofs, b, 0x3a2f55, 0x9a86c4);
    else addSolid(walls, roofs, b, WALL_TINTS[i % WALL_TINTS.length]!, 0x655a78);
  });
  for (const r of CITY.ramps) addSolid(rampSides, rampTops, r, 0x8a4a2a, 0xffffff);
  const stripes = paint(64, 64, (c) => {
    c.fillStyle = '#d9783a';
    c.fillRect(0, 0, 64, 64);
    c.fillStyle = '#f0b15c';
    c.fillRect(0, 0, 12, 64);
  });
  const plain = new THREE.MeshLambertMaterial({ vertexColors: true });
  scene.add(
    walls.mesh(
      new THREE.MeshLambertMaterial({
        map: windows,
        vertexColors: true,
        emissiveMap: windows,
        emissive: 0xffffff,
        emissiveIntensity: 0.3,
      })
    ),
    roofs.mesh(plain),
    rampSides.mesh(plain),
    rampTops.mesh(new THREE.MeshLambertMaterial({ map: stripes, vertexColors: true })),
    ...billboards(),
    ...lamps()
  );

  const padTop = new THREE.MeshBasicMaterial({ color: 0x66f0e0 });
  const beam = new THREE.MeshBasicMaterial({
    color: 0x66f0e0,
    transparent: true,
    opacity: 0.16,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  for (const p of CITY.pads) {
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(p.r, p.r * 1.1, 0.12, 28), padTop);
    disc.position.set(p.x, 0.06, p.z);
    const glow = new THREE.Mesh(
      new THREE.CylinderGeometry(p.r * 0.9, p.r * 0.9, 5, 28, 1, true),
      beam
    );
    glow.position.set(p.x, 2.5, p.z);
    scene.add(disc, glow);
  }

  return {
    scene,
    update(time) {
      beam.opacity = 0.14 + 0.07 * Math.sin(time * 4);
    },
  };
}

const PAINTS = [0xe8503a, 0x35a7d8, 0xf2c14e, 0x6fce6a, 0xb46ae0, 0xf08a3c, 0xe9e4f2, 0xe86a9a];

/** Forward is +z. `tilt` carries the nose up and down; the rider sits in it. */
export function createCarView(index: number): { root: THREE.Group; tilt: THREE.Group } {
  const root = new THREE.Group();
  const tilt = new THREE.Group();
  root.add(tilt);
  const box = (w: number, h: number, l: number, x: number, y: number, z: number, m: THREE.Material) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), m);
    mesh.position.set(x, y, z);
    tilt.add(mesh);
  };
  const body = new THREE.MeshLambertMaterial({ color: PAINTS[index % PAINTS.length] });
  const dark = new THREE.MeshLambertMaterial({ color: 0x1b1728 });
  const light = new THREE.MeshBasicMaterial({ color: 0xfff1c4 });
  const tail = new THREE.MeshBasicMaterial({ color: 0xff4a4a });
  box(2, 0.45, 4.2, 0, 0.6, 0, body);
  box(1.9, 0.3, 1.3, 0, 0.95, 1.25, body);
  box(1.9, 0.5, 0.5, 0, 1.05, -1.6, body);
  box(2.2, 0.1, 0.6, 0, 1.55, -1.9, dark);
  box(1.5, 0.08, 1.9, 0, 0.84, -0.4, dark);
  for (const x of [-0.65, 0.65]) {
    box(0.4, 0.2, 0.08, x, 0.85, 2.1, light);
    box(0.4, 0.16, 0.08, x, 0.7, -2.1, tail);
  }
  const wheel = new THREE.CylinderGeometry(0.48, 0.48, 0.35, 16).rotateZ(Math.PI / 2);
  for (const x of [-1.05, 1.05]) {
    for (const z of [-1.35, 1.35]) {
      const mesh = new THREE.Mesh(wheel, dark);
      mesh.position.set(x, 0.48, z);
      tilt.add(mesh);
    }
  }
  return { root, tilt };
}
