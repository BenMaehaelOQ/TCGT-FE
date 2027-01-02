/**
 * Plain test page for an online match: coloured capsules on a flat square.
 * ?match=name picks the match, ?lag=100 adds a pretend round trip in milliseconds,
 * ?server=ws://host:port points at another server.
 */
import * as THREE from 'three';
import { ARENA_HALF } from '../protocol';
import { NetClient, type PlayerInput, type SeenUnit } from './NetClient';

const params = new URLSearchParams(location.search);
const host = location.hostname || 'localhost';
const server = params.get('server') ?? `ws://${host}:8787`;
const match = params.get('match') ?? 'test';
const lag = Math.max(0, Math.min(1000, Number(params.get('lag')) || 0));

const TEAM_COLOR = { blue: 0x4d9de0, red: 0xe1574c } as const;

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio));
document.body.append(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x14181d);
const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 200);
scene.add(new THREE.HemisphereLight(0xffffff, 0x554433, 2.4));
const floor = new THREE.Mesh(
  new THREE.PlaneGeometry(ARENA_HALF * 2, ARENA_HALF * 2),
  new THREE.MeshStandardMaterial({ color: 0x39443c })
);
floor.rotation.x = -Math.PI / 2;
const grid = new THREE.GridHelper(ARENA_HALF * 2, 30, 0x5b695f, 0x46534a);
grid.position.y = 0.01;
scene.add(floor, grid);

function resize(): void {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

// --- Input ---
const held = new Set<string>();
const pointer = new THREE.Vector2();
const aim = new THREE.Vector3();
let walkTo: THREE.Vector3 | null = null;
let dodge = false;
const me = new THREE.Vector3();
const ray = new THREE.Raycaster();
const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

function updateAim(): void {
  ray.setFromCamera(pointer, camera);
  ray.ray.intersectPlane(ground, aim);
}
addEventListener('pointermove', (e) => {
  pointer.set((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2);
});
addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('pointerdown', (e) => {
  if (e.button !== 2) return;
  pointer.set((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2);
  updateAim();
  walkTo = aim.clone();
});
addEventListener('keydown', (e) => {
  if (e.repeat) return;
  held.add(e.code);
  if (e.code.startsWith('Shift')) dodge = true;
});
addEventListener('keyup', (e) => held.delete(e.code));
addEventListener('blur', () => held.clear());

function readInput(): PlayerInput {
  let x = Number(held.has('KeyD')) - Number(held.has('KeyA'));
  let z = Number(held.has('KeyS')) - Number(held.has('KeyW'));
  if (x || z) walkTo = null;
  else if (walkTo) {
    x = walkTo.x - me.x;
    z = walkTo.z - me.z;
    const d = Math.hypot(x, z);
    // The fighter glides to a stop, so let go a little early.
    if (d < 0.9) {
      walkTo = null;
      x = z = 0;
    } else {
      x /= d;
      z /= d;
    }
  }
  const input: PlayerInput = {
    wishX: x,
    wishZ: z,
    dodge,
    charge: held.has('KeyQ'),
    aimX: aim.x,
    aimZ: aim.z,
  };
  dodge = false;
  return input;
}

// --- Drawing ---
interface Body {
  root: THREE.Group;
  skin: THREE.MeshStandardMaterial;
  hp: THREE.Mesh;
  glow: THREE.Mesh;
}
const bodies = new Map<number, Body>();
const balls = new Map<number, THREE.Mesh>();
const booms: { mesh: THREE.Mesh; born: number }[] = [];
const capsule = new THREE.CapsuleGeometry(0.5, 1, 6, 16);
const sphere = new THREE.SphereGeometry(1, 16, 12);
const bar = new THREE.BoxGeometry(1, 0.12, 0.3);
const ballMaterial = new THREE.MeshBasicMaterial({ color: 0xff7a2e });
const glowMaterial = new THREE.MeshBasicMaterial({
  color: 0xffa040,
  transparent: true,
  opacity: 0.6,
});

function makeBody(u: SeenUnit, own: boolean): Body {
  const root = new THREE.Group();
  const skin = new THREE.MeshStandardMaterial({ color: TEAM_COLOR[u.team] });
  const torso = new THREE.Mesh(capsule, skin);
  torso.position.y = 1;
  const nose = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.25, 0.6), skin);
  nose.position.set(0, 1.3, 0.6);
  const glow = new THREE.Mesh(sphere, glowMaterial);
  glow.position.y = 2.3;
  const hp = new THREE.Mesh(
    bar,
    new THREE.MeshBasicMaterial({ color: TEAM_COLOR[u.team] })
  );
  root.add(torso, nose, glow);
  if (own) {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.75, 0.9, 32),
      new THREE.MeshBasicMaterial({ color: 0xffffff })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.03;
    root.add(ring);
  }
  if (u.kind === 'creature') root.scale.setScalar(0.6);
  scene.add(root, hp);
  return { root, skin, hp, glow };
}

function drawUnits(units: SeenUnit[], ownId: number): void {
  const seen = new Set<number>();
  for (const u of units) {
    seen.add(u.id);
    let b = bodies.get(u.id);
    if (!b) bodies.set(u.id, (b = makeBody(u, u.id === ownId)));
    const dead = u.hp <= 0;
    b.root.position.set(u.x, 0, u.z);
    b.root.rotation.y = u.facing;
    b.root.scale.y = dead ? 0.15 : u.rolling ? 0.55 : b.root.scale.x;
    b.skin.color.setHex(dead ? 0x666666 : TEAM_COLOR[u.team]);
    b.glow.visible = u.charge >= 0;
    b.glow.scale.setScalar(0.15 + Math.max(0, u.charge) * 0.4);
    const share = Math.max(0.001, u.hp / u.maxHp);
    b.hp.visible = !dead;
    b.hp.scale.x = share * 1.8;
    b.hp.position.set(u.x - (1 - share) * 0.9, 3, u.z - 0.5);
    if (u.id === ownId) me.set(u.x, 0, u.z);
  }
  for (const [id, b] of bodies) {
    if (seen.has(id)) continue;
    scene.remove(b.root, b.hp);
    bodies.delete(id);
  }
}

// --- Loop ---
const client = new NetClient({
  socket: new WebSocket(`${server}/?match=${encodeURIComponent(match)}`),
  input: readInput,
  lagMs: lag / 2,
  onEvent(e) {
    if (e.e !== 'boom') return;
    const mesh = new THREE.Mesh(sphere, glowMaterial.clone());
    mesh.position.set(e.x, 0.4, e.z);
    scene.add(mesh);
    booms.push({ mesh, born: performance.now() });
  },
});

const statusEl = document.getElementById('status')!;
const netEl = document.getElementById('net')!;
function median(list: number[]): number {
  return list.slice(-60).sort((a, b) => a - b)[Math.min(30, list.length >> 1)] ?? 0;
}
setInterval(() => {
  const own = client.view().units.find((u) => u.id === client.welcome?.id);
  const text = {
    connecting: 'Connecting…',
    closed: `No match server at ${server}. Start it with "npm run online".`,
    full: `Match "${match}" already has ten players.`,
    'wrong version': 'This page is out of date. Reload it.',
    playing: `Match "${match}", ${client.team} team`,
  }[client.status];
  statusEl.textContent = text;
  netEl.textContent =
    client.status === 'playing' && own
      ? `Health ${Math.ceil(own.hp)}   Mana ${Math.floor(own.mana)}\n` +
        `Units ${bodies.size}   Delay ${median(client.measures.ackMs).toFixed(0)} ms`
      : '';
}, 250);

renderer.setAnimationLoop(() => {
  updateAim();
  client.advance();
  const v = client.view();
  drawUnits(v.units, client.welcome?.id ?? -1);

  const live = new Set(v.balls.map((b) => b[0]));
  for (const [id, x, y, z, r] of v.balls) {
    let m = balls.get(id);
    if (!m) {
      m = new THREE.Mesh(sphere, ballMaterial);
      scene.add(m);
      balls.set(id, m);
    }
    m.position.set(x, y, z);
    m.scale.setScalar(r);
  }
  for (const [id, m] of balls) {
    if (live.has(id)) continue;
    scene.remove(m);
    balls.delete(id);
  }
  const now = performance.now();
  for (let i = booms.length - 1; i >= 0; i--) {
    const { mesh, born } = booms[i]!;
    const k = (now - born) / 400;
    mesh.scale.setScalar(0.5 + k * 1.5);
    (mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.7 * (1 - k));
    if (k >= 1) {
      scene.remove(mesh);
      (mesh.material as THREE.Material).dispose();
      booms.splice(i, 1);
    }
  }
  // Fixed overhead angle, following our own fighter.
  camera.position.set(me.x, 24, me.z + 15);
  camera.lookAt(me.x, 0, me.z);
  renderer.render(scene, camera);
});

// For looking at the connection from the browser console.
(window as unknown as { online: unknown }).online = client;
