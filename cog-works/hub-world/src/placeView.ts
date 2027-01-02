/**
 * The looks of the place. Outlines and slopes are real (see `layout.ts`); colors,
 * walls, signs and plants are guesses. Only the card art is loaded from files.
 */
import * as THREE from 'three';
import { isTouchDevice } from '../../game/src/input/touchDevice';
import {
  AREAS,
  BUILDINGS,
  CANOPIES,
  CLIFF,
  DOOR,
  HALF,
  LAND,
  PADS,
  RAMPS,
  ROADS,
  SEA_Y,
  TRAIL,
  TREES,
  WHIRLPOOL,
  isInside,
  landAt,
  type Building,
} from './layout';
import { topAt } from './physics';

const HAZE = 0xcfe4ee;
/** Width of one piece of wall, with its door or window. */
const BAY = 4;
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
  texture.wrapS = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** The same scatter for everyone. */
function dice(seed: number): () => number {
  let s = seed;
  return () => (s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff;
}

const AREA_COLOR: Record<string, string> = {
  homes: '#8fa35c',
  shops: '#b9a98c',
  golf: '#79b04f',
  green: '#86ad55',
  lot: '#55565c',
  pool: '#4cc4dc',
};

const TRAIL_COLOR = '#b0623f';

/** Everything flat, in one picture of the whole place. */
function groundTexture(): THREE.Texture {
  const size = isTouchDevice() ? 2048 : 4096;
  const k = size / (HALF * 2);
  return paint(size, size, (c) => {
    c.scale(k, k);
    c.translate(HALF, HALF);
    c.lineJoin = c.lineCap = 'round';
    const trace = (points: readonly number[], close: boolean) => {
      c.beginPath();
      for (let i = 0; i < points.length; i += 2) c.lineTo(points[i]!, points[i + 1]!);
      if (close) c.closePath();
    };
    const stroke = (r: { points: readonly number[] }, width: number, color: string) => {
      trace(r.points, false);
      c.lineWidth = width;
      c.strokeStyle = color;
      c.stroke();
    };

    // Dry grass over old lava
    c.fillStyle = '#9c9555';
    c.fillRect(-HALF, -HALF, HALF * 2, HALF * 2);
    const roll = dice(3);
    for (let i = 0; i < 5000; i++) {
      c.fillStyle = ['#8a8a4a', '#aaa163', '#5d5142', '#7f8a48'][i % 4]!;
      c.globalAlpha = 0.5;
      const r = 0.5 + roll() * 2;
      c.beginPath();
      c.ellipse((roll() * 2 - 1) * HALF, (roll() * 2 - 1) * HALF, r * 1.6, r, roll() * 3, 0, 7);
      c.fill();
    }
    c.globalAlpha = 1;

    const order = ['homes', 'shops', 'golf', 'green', 'lot', 'pool'];
    const aisles = ROADS.filter((r) => r.kind === 'aisle');
    for (const kind of order) {
      for (const a of AREAS) {
        if (a.kind !== kind) continue;
        trace(a.points, true);
        c.fillStyle = AREA_COLOR[kind]!;
        c.fill();
        if (kind !== 'lot') continue;
        // Parking spaces on both sides of each aisle
        c.save();
        c.clip();
        for (const r of aisles) {
          c.lineCap = 'butt';
          c.setLineDash([0.15, 2.6]);
          stroke(r, r.width + 10, '#e8e6dd');
          c.setLineDash([]);
          c.lineCap = 'round';
        }
        c.restore();
      }
    }
    for (const r of ROADS) if (r.kind === 'path') stroke(r, r.width, '#cfc3ac');
    stroke(TRAIL, TRAIL.width, TRAIL_COLOR);
    for (const r of ROADS) if (r.kind === 'road') stroke(r, r.width + 1.2, '#c9c2b2');
    for (const r of aisles) stroke(r, r.width, '#4b4c52');
    for (const r of ROADS) if (r.kind === 'road') stroke(r, r.width, '#3f4046');
    c.lineCap = 'butt';
    c.setLineDash([3, 3]);
    for (const r of ROADS) if (r.kind === 'road') stroke(r, 0.25, '#e7bd3e');
    c.setLineDash([]);
  });
}

function createLand(): THREE.Object3D[] {
  const { heights, step, side } = LAND;
  const position: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  for (let i = 0; i < heights.length; i++) {
    const [col, row] = [i % side, Math.floor(i / side)];
    position.push(col * step - HALF, heights[i]!, row * step - HALF);
    uv.push(col / (side - 1), 1 - row / (side - 1));
    if (col === side - 1 || row === side - 1) continue;
    // Split like `landAt`: along the line from north-east to south-west
    index.push(i, i + side, i + 1, i + 1, i + side, i + side + 1);
  }
  const ground = new THREE.BufferGeometry();
  ground.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  ground.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  ground.setIndex(index);
  ground.computeVertexNormals();

  // Cliffs down to the sea, around the edge
  const rock = new Faces();
  const ring: Array<[number, number]> = [];
  for (let i = 0; i < side - 1; i++) ring.push([i * step - HALF, -HALF]);
  for (let i = 0; i < side - 1; i++) ring.push([HALF, i * step - HALF]);
  for (let i = 0; i < side - 1; i++) ring.push([HALF - i * step, HALF]);
  for (let i = 0; i < side - 1; i++) ring.push([-HALF, HALF - i * step]);
  ring.forEach(([ax, az], i) => {
    const [bx, bz] = ring[(i + 1) % ring.length]!;
    rock.quad(
      [[bx, SEA_Y - 5, bz], [ax, SEA_Y - 5, az], [ax, landAt(ax, az), az], [bx, landAt(bx, bz), bz]],
      [0, 0, 1, 1],
      [0x3a322c, 0x463b33, 0x322c28][i % 3]!
    );
  });
  const sea = new THREE.Mesh(
    new THREE.CircleGeometry(3800, 48).rotateX(-Math.PI / 2).translate(0, SEA_Y, 0),
    new THREE.MeshLambertMaterial({ color: 0x1f86ad })
  );
  return [
    new THREE.Mesh(ground, new THREE.MeshLambertMaterial({ map: groundTexture() })),
    rock.mesh(new THREE.MeshLambertMaterial({ vertexColors: true })),
    sea,
  ];
}

type Triple = readonly [number, number, number];

class Faces {
  private readonly position: number[] = [];
  private readonly uv: number[] = [];
  private readonly color: number[] = [];

  triangle(corners: readonly Triple[], uvs: readonly (readonly [number, number])[], tint: number): void {
    const c = new THREE.Color(tint);
    corners.forEach((p, i) => {
      this.position.push(...p);
      this.uv.push(...uvs[i]!);
      this.color.push(c.r, c.g, c.b);
    });
  }

  /** Corners run counter-clockwise from the lower left, seen from outside. */
  quad(
    [a, b, c, d]: readonly [Triple, Triple, Triple, Triple],
    [u0, v0, u1, v1]: readonly [number, number, number, number],
    tint: number
  ): void {
    this.triangle([a, b, c], [[u0, v0], [u1, v0], [u1, v1]], tint);
    this.triangle([a, c, d], [[u0, v0], [u1, v1], [u0, v1]], tint);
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

/** An outline as corners that run clockwise seen from above. */
function cornersOf(points: readonly number[]): THREE.Vector2[] {
  const out: THREE.Vector2[] = [];
  for (let i = 0; i < points.length; i += 2) out.push(new THREE.Vector2(points[i]!, points[i + 1]!));
  return THREE.ShapeUtils.isClockWise(out) ? out.reverse() : out;
}

/** A flat or sloped lid over an outline. */
function addTop(faces: Faces, points: readonly number[], height: (x: number, z: number) => number, tint: number): void {
  const corners = cornersOf(points);
  for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(corners, [])) {
    // z grows toward the viewer, so the order turns around
    const tri = [a!, c!, b!].map((i) => corners[i]!);
    faces.triangle(
      tri.map((p) => [p.x, height(p.x, p.y), p.y] as const),
      tri.map((p) => [p.x / 8, p.y / 8] as const),
      tint
    );
  }
}

/** Calls back for each side, left to right as seen from outside. */
function eachSide(
  points: readonly number[],
  on: (ax: number, az: number, bx: number, bz: number, length: number) => void
): void {
  const corners = cornersOf(points);
  corners.forEach((p, i) => {
    const q = corners[(i + 1) % corners.length]!;
    on(q.x, q.y, p.x, p.y, p.distanceTo(q));
  });
}

/** One shop front: glass and a door under a wooden band. */
function shopTexture(): THREE.Texture {
  return paint(256, 256, (c) => {
    c.fillStyle = '#efe3c8';
    c.fillRect(0, 0, 256, 256);
    c.fillStyle = '#6b4a30';
    c.fillRect(0, 0, 256, 34);
    c.fillRect(0, 92, 256, 14);
    c.fillStyle = '#35535c';
    c.fillRect(26, 116, 204, 122);
    c.fillStyle = '#7fb0b6';
    c.fillRect(34, 124, 88, 90);
    c.fillRect(134, 124, 88, 108);
    c.fillStyle = '#ffffff40';
    c.beginPath();
    c.moveTo(50, 124);
    c.lineTo(84, 124);
    c.lineTo(54, 214);
    c.lineTo(34, 214);
    c.lineTo(34, 172);
    c.fill();
    c.fillStyle = '#c9b48d';
    c.fillRect(0, 238, 256, 18);
  });
}

/** Two floors with balconies. */
function homeTexture(): THREE.Texture {
  return paint(256, 256, (c) => {
    c.fillStyle = '#e9dfca';
    c.fillRect(0, 0, 256, 256);
    c.fillStyle = '#7a5a3e';
    c.fillRect(0, 0, 256, 16);
    for (const y of [34, 150]) {
      c.fillStyle = '#48616b';
      c.fillRect(48, y, 160, 78);
      c.fillStyle = '#e9dfca';
      c.fillRect(124, y, 8, 78);
      c.fillStyle = '#9b7a58';
      c.fillRect(20, y + 56, 216, 6);
      for (let x = 20; x < 236; x += 16) c.fillRect(x, y + 56, 4, 30);
      c.fillRect(20, y + 84, 216, 6);
    }
  });
}

const WALL_TINTS = [0xffffff, 0xfff0dc, 0xf6e6d4, 0xeef0e4];
const ROOF_TINT = { shop: 0x8c5a40, home: 0x6f6a58 } as const;
/** How far walls reach below the ground, where the land falls away. */
const ROOTS = 9;

function createBuildings(): THREE.Object3D[] {
  const walls = { shop: new Faces(), home: new Faces() };
  const plain = new Faces();
  BUILDINGS.forEach((b, i) => {
    const tint = WALL_TINTS[i % WALL_TINTS.length]!;
    eachSide(b.points, (ax, az, bx, bz, length) => {
      const bays = Math.max(1, Math.round(length / BAY));
      // Too narrow for a window
      const u: [number, number] = length < BAY * 0.6 ? [0, 0.08] : [0, bays];
      walls[b.kind].quad(
        [[ax, b.level, az], [bx, b.level, bz], [bx, b.top, bz], [ax, b.top, az]],
        [u[0], 0, u[1], 1],
        tint
      );
      // Cut off by the edge of the map: the cliff is already there
      if (Math.min(Math.abs(ax), Math.abs(bx)) >= HALF || Math.min(Math.abs(az), Math.abs(bz)) >= HALF) return;
      plain.quad(
        [[ax, b.level - ROOTS, az], [bx, b.level - ROOTS, bz], [bx, b.level, bz], [ax, b.level, az]],
        [0, 0, 1, 1],
        0x6e6255
      );
    });
    addTop(plain, b.points, () => b.top, ROOF_TINT[b.kind]);
  });
  for (const o of CANOPIES) {
    eachSide(o.points, (ax, az, bx, bz) => {
      plain.quad(
        [[ax, o.top - 0.8, az], [bx, o.top - 0.8, bz], [bx, o.top, bz], [ax, o.top, az]],
        [0, 0, 1, 1],
        0xf2efe6
      );
      const post = (x: number, z: number) => [x, landAt(x, z), z] as const;
      const [a, d] = [post(ax, az), post(ax + (bx - ax) * 0.05, az + (bz - az) * 0.05)];
      plain.quad([a, d, [d[0], o.top, d[2]], [a[0], o.top, a[2]]], [0, 0, 1, 1], 0xb9b4a6);
    });
    addTop(plain, o.points, () => o.top, 0xf2efe6);
  }
  const wall = (map: THREE.Texture) => new THREE.MeshLambertMaterial({ map, vertexColors: true });
  return [
    walls.shop.mesh(wall(shopTexture())),
    walls.home.mesh(wall(homeTexture())),
    plain.mesh(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })),
  ];
}

function createRamps(): THREE.Object3D[] {
  const sides = new Faces();
  const tops = new Faces();
  for (const r of RAMPS) {
    const h = (x: number, z: number) => topAt(r, x, z);
    eachSide(r.points, (ax, az, bx, bz) =>
      sides.quad(
        [[ax, landAt(ax, az) - 1, az], [bx, landAt(bx, bz) - 1, bz], [bx, h(bx, bz), bz], [ax, h(ax, az), az]],
        [0, 0, 1, 1],
        0x8a4a2a
      )
    );
    addTop(tops, r.points, h, 0xffffff);
  }
  const stripes = paint(64, 64, (c) => {
    c.fillStyle = '#e0813f';
    c.fillRect(0, 0, 64, 64);
    c.fillStyle = '#f6c77a';
    c.fillRect(0, 0, 14, 64);
  });
  stripes.wrapT = THREE.RepeatWrapping;
  return [
    sides.mesh(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })),
    tops.mesh(new THREE.MeshLambertMaterial({ map: stripes, vertexColors: true })),
  ];
}

/** The lava shelf with the end of the path, and the whirlpool in its cove. */
function createCliff(): { parts: THREE.Object3D[]; update: (time: number) => void } {
  const sides = new Faces();
  const tops = new Faces();
  const path = new Faces();
  for (const s of CLIFF) {
    const h = (x: number, z: number) => topAt(s, x, z);
    eachSide(s.points, (ax, az, bx, bz, length) => {
      // Broken up, so a long wall does not look poured
      const n = Math.max(1, Math.round(length / 4));
      for (let i = 0; i < n; i++) {
        const at = (t: number, y?: number): Triple => {
          const [x, z] = [ax + (bx - ax) * t, az + (bz - az) * t];
          return [x, y ?? h(x, z), z];
        };
        const [t0, t1] = [i / n, (i + 1) / n];
        sides.quad([at(t0, SEA_Y - 5), at(t1, SEA_Y - 5), at(t1), at(t0)], [0, 0, 1, 1], [0x3a322c, 0x463b33, 0x322c28][i % 3]!);
      }
    });
    addTop(tops, s.points, h, 0xffffff);
    const { points, width } = TRAIL;
    for (let i = 2; i < points.length; i += 2) {
      const [ax, az, bx, bz] = points.slice(i - 2, i + 2) as [number, number, number, number];
      if (!isInside(s.points, (ax + bx) / 2, (az + bz) / 2)) continue;
      const l = Math.hypot(bx - ax, bz - az) * 2;
      const [ox, oz] = [((bz - az) * width) / l, (-(bx - ax) * width) / l];
      const at = (x: number, z: number): Triple => [x, h(x, z) + 0.06, z];
      path.quad([at(ax + ox, az + oz), at(bx + ox, bz + oz), at(bx - ox, bz - oz), at(ax - ox, az - oz)], [0, 0, 1, 1], new THREE.Color(TRAIL_COLOR).getHex());
    }
  }
  const lava = paint(256, 256, (c) => {
    c.fillStyle = '#453c37';
    c.fillRect(0, 0, 256, 256);
    const roll = dice(5);
    for (let i = 0; i < 260; i++) {
      c.fillStyle = ['#574b43', '#352e2b', '#64564b'][i % 3]!;
      c.fillRect(roll() * 256, roll() * 256, 4 + roll() * 18, 3 + roll() * 8);
    }
  });
  lava.wrapT = THREE.RepeatWrapping;

  const pool = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uTime: { value: 0 } },
    vertexShader: /* glsl */ `varying vec2 vAt;
void main() {
  vAt = uv * 2.0 - 1.0;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
    fragmentShader: /* glsl */ `varying vec2 vAt;
uniform float uTime;
void main() {
  float r = length(vAt);
  float turn = atan(vAt.y, vAt.x);
  // Arms that wind tighter and run faster toward the middle
  float arms = sin(turn * 4.0 + 9.0 * log(r + 0.06) + uTime * 3.0);
  float fine = sin(turn * 11.0 + 16.0 * log(r + 0.06) + uTime * 5.0);
  float foam = smoothstep(0.35, 0.95, arms * 0.75 + fine * 0.35) * smoothstep(0.1, 0.35, r);
  vec3 c = mix(vec3(0.01, 0.06, 0.12), vec3(0.08, 0.42, 0.55), smoothstep(0.05, 0.9, r));
  c = mix(c, vec3(0.92, 0.98, 1.0), foam);
  gl_FragColor = vec4(c, 1.0 - smoothstep(0.82, 1.0, r));
  #include <colorspace_fragment>
}`,
  });
  const whirl = new THREE.Mesh(new THREE.PlaneGeometry(WHIRLPOOL.r * 2, WHIRLPOOL.r * 2).rotateX(-Math.PI / 2), pool);
  whirl.position.set(WHIRLPOOL.x, SEA_Y + 0.4, WHIRLPOOL.z);
  return {
    parts: [
      sides.mesh(new THREE.MeshLambertMaterial({ vertexColors: true })),
      tops.mesh(new THREE.MeshLambertMaterial({ map: lava, vertexColors: true })),
      path.mesh(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })),
      whirl,
    ],
    update(time) {
      pool.uniforms.uTime!.value = time;
    },
  };
}

interface Spot {
  x: number;
  z: number;
  yaw: number;
  length: number;
}

/** Middles of a building's walls, longest first, with the way they face. */
function wallsOf(b: Building): Spot[] {
  const out: Spot[] = [];
  eachSide(b.points, (ax, az, bx, bz, length) => {
    const [x, z] = [(ax + bx) / 2, (az + bz) / 2];
    let yaw = Math.atan2(-(bz - az), bx - ax);
    if (isInside(b.points, x + Math.sin(yaw) * 0.2, z + Math.cos(yaw) * 0.2)) yaw += Math.PI;
    out.push({ x, z, yaw, length });
  });
  return out.sort((a, b2) => b2.length - a.length);
}

function board(wide: number, high: number, face: THREE.Material): THREE.Group {
  const group = new THREE.Group();
  const art = new THREE.Mesh(new THREE.PlaneGeometry(wide, high), face);
  art.position.z = 0.17;
  const frame = new THREE.MeshLambertMaterial({ color: 0x4a3222 });
  group.add(art, new THREE.Mesh(new THREE.BoxGeometry(wide + 0.5, high + 0.5, 0.3), frame));
  return group;
}

/** A wooden name plate. */
const plate = (big: string, small: string) =>
  paint(1024, 256, (c) => {
    c.fillStyle = '#4a3222';
    c.fillRect(0, 0, 1024, 256);
    c.strokeStyle = '#e9cf9a';
    c.lineWidth = 8;
    c.strokeRect(16, 16, 992, 224);
    c.fillStyle = '#f7ead0';
    c.textAlign = 'center';
    c.font = "700 92px Cinzel, Georgia, serif";
    c.fillText(big, 512, 118, 940);
    c.font = "700 62px Cinzel, Georgia, serif";
    c.fillText(small, 512, 200, 940);
  });

/** Card art above the shop fronts, and the center's name where visitors land. */
function createSigns(): THREE.Object3D[] {
  const loader = new THREE.TextureLoader();
  const posters = ART.map((url) => {
    const map = loader.load(url);
    map.colorSpace = THREE.SRGBColorSpace;
    return new THREE.MeshBasicMaterial({ map });
  });
  const out: THREE.Object3D[] = [];
  let n = 0;
  for (const b of BUILDINGS) {
    if (b.kind !== 'shop') continue;
    for (const w of wallsOf(b).slice(0, b.r > 60 ? 4 : 2)) {
      if (w.length < 14) continue;
      const wide = 8;
      const high = (wide * 250) / 480;
      const poster = board(wide, high, posters[n++ % posters.length]!);
      poster.position.set(w.x + Math.sin(w.yaw) * 0.2, b.top + high / 2 - 0.6, w.z + Math.cos(w.yaw) * 0.2);
      poster.rotation.y = w.yaw;
      out.push(poster);
    }
  }
  const name = new THREE.MeshBasicMaterial({ map: plate('Keauhou', 'Shopping Center') });
  const cliff = new THREE.MeshBasicMaterial({ map: plate('End of the World', 'Follow the red path') });
  // Beside the way from the big lot to the shops, at the south corner, and along the path
  for (const [x, z, yaw, face] of [
    [-22, -3, Math.PI * 1.1, name],
    [14, 226, 0, name],
    [-92, -50, Math.PI / 2, cliff],
    [-266, -55, Math.PI / 2, cliff],
  ] as const) {
    const sign = board(9, 2.25, face);
    sign.position.set(x, landAt(x, z) + 2.2, z);
    sign.rotation.y = yaw;
    out.push(sign);
  }
  return out;
}

function createPalms(): THREE.Object3D[] {
  const trunk = new THREE.CylinderGeometry(0.16, 0.26, 7.4, 7).translate(0, 3.4, 0);
  const leaf = new Faces();
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const [s, c] = [Math.sin(a), Math.cos(a)];
    const green = [0x4f8f3a, 0x64a544, 0x3f7d36][i % 3]!;
    // Out and up, then hanging down
    const at = (out: number, y: number, side: number): Triple => [s * out + c * side, y, c * out - s * side];
    leaf.quad([at(0, 7, -0.15), at(0, 7, 0.15), at(1.7, 7.7, 0.5), at(1.7, 7.7, -0.5)], [0, 0, 1, 1], green);
    leaf.triangle([at(1.7, 7.7, -0.5), at(1.7, 7.7, 0.5), at(3.6, 6, 0)], [[0, 0], [1, 0], [0, 1]], green);
  }
  const crown = leaf.mesh(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  const trunks = new THREE.InstancedMesh(trunk, new THREE.MeshLambertMaterial({ color: 0x8b7355 }), TREES.length);
  const crowns = new THREE.InstancedMesh(crown.geometry, crown.material, TREES.length);
  const roll = dice(11);
  TREES.forEach(([x, z], i) => {
    const size = 0.85 + roll() * 0.35;
    const m = new THREE.Matrix4()
      .makeTranslation(x, landAt(x, z), z)
      .multiply(new THREE.Matrix4().makeRotationY(roll() * 6))
      .multiply(new THREE.Matrix4().makeScale(size, size, size));
    trunks.setMatrixAt(i, m);
    crowns.setMatrixAt(i, m);
  });
  return [trunks, crowns];
}

/** The way into the card shop: a glowing doorway, a mat and a sign above. */
function createDoor(): THREE.Object3D[] {
  const { x, z, yaw, r } = DOOR;
  const y = landAt(x, z);
  const light = new THREE.MeshBasicMaterial({ color: 0xffb454 });
  const mat = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.05, 0.3, 28), light);
  mat.position.set(x, y, z);
  const door = new THREE.Group();
  const opening = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 3), light);
  opening.position.set(0, 1.5, -1.05);
  const sign = board(6, 1.5, new THREE.MeshBasicMaterial({ map: plate('Card Shop', 'Walk in') }));
  sign.position.set(0, 4.1, -0.9);
  door.add(opening, sign);
  door.position.set(x, y, z);
  door.rotation.y = yaw;
  return [mat, door];
}

/** Afternoon sky with a few clouds, seen from inside. */
function createSky(): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(3500, 32, 20),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: { uHaze: { value: new THREE.Color(HAZE) } },
      vertexShader: /* glsl */ `varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
      fragmentShader: /* glsl */ `varying vec3 vDir;
uniform vec3 uHaze;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.99, 78.23))) * 43758.5); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y);
}
void main() {
  vec3 d = normalize(vDir);
  float up = max(d.y, 0.0);
  vec3 c = mix(uHaze, vec3(0.10, 0.36, 0.72), smoothstep(0.0, 0.6, up));
  vec2 p = d.xz / (up + 0.12) * 1.6;
  float cloud = noise(p) * 0.55 + noise(p * 2.3) * 0.3 + noise(p * 5.1) * 0.15;
  c = mix(c, vec3(1.0), smoothstep(0.55, 0.8, cloud) * smoothstep(0.03, 0.2, up) * 0.85);
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}`,
    })
  );
  mesh.name = 'sky';
  return mesh;
}

export interface PlaceView {
  readonly scene: THREE.Scene;
  /** All there is under the sky. */
  readonly outside: THREE.Group;
  /** Hides the outside while the player is in a room. */
  setIndoors(indoors: boolean): void;
  update(time: number): void;
}

export function createPlace(): PlaceView {
  const scene = new THREE.Scene();
  const outside = new THREE.Group();
  const cliff = createCliff();
  scene.background = new THREE.Color(HAZE);
  scene.fog = new THREE.Fog(HAZE, 250, 2600);
  const sun = new THREE.DirectionalLight(0xfff0d0, 2.6);
  // From the south-west, over the sea
  sun.position.set(-70, 90, 50);
  scene.add(
    new THREE.HemisphereLight(0xd8ecff, 0x8a7a5a, 1.7),
    sun,
    outside
  );
  outside.add(
    ...createDoor(),
    createSky(),
    ...createLand(),
    ...createBuildings(),
    ...createRamps(),
    ...cliff.parts,
    ...createSigns(),
    ...createPalms()
  );

  const padTop = new THREE.MeshBasicMaterial({ color: 0x19cdbb });
  const beam = new THREE.MeshBasicMaterial({
    color: 0x19cdbb,
    transparent: true,
    opacity: 0.25,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  for (const p of PADS) {
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(p.r, p.r * 1.1, 0.5, 28), padTop);
    disc.position.set(p.x, p.y - 0.1, p.z);
    const glow = new THREE.Mesh(new THREE.CylinderGeometry(p.r * 0.9, p.r * 0.9, 5, 28, 1, true), beam);
    glow.position.set(p.x, p.y + 2.5, p.z);
    outside.add(disc, glow);
  }

  return {
    scene,
    outside,
    setIndoors(indoors) {
      outside.visible = !indoors;
      // What shows past the walls of a room
      scene.background = new THREE.Color(indoors ? 0x150e20 : HAZE);
    },
    update(time) {
      cliff.update(time);
      beam.opacity = 0.25 + 0.1 * Math.sin(time * 4);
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
