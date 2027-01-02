/** Look around the three-lane map and walk a fighter over it. */
import * as THREE from 'three';
import { createAppScene } from '../../game/src/app/scene';
import {
  FIGHTER_ORDER,
  fighterLabel,
  loadFighterCatalog,
} from '../../game/src/model/fighterRegistry';
import { InputMap } from '../../game/src/input/InputMap';
import { HubWorld } from '../../hub-world/src';
import { THREE_LANE_MAP, WalkMap, type Point } from './map';
import { respawnSeconds } from './respawn';
import { Minimap } from './view/Minimap';
import { OverheadCamera } from './view/OverheadCamera';
import { Walker } from './view/Walker';
import { createControls } from './view/controls';
import { createStructures } from './view/structures';
import { createTerrain } from './view/terrain';

const element = <T extends HTMLElement>(id: string) =>
  document.getElementById(id) as T;

const map = THREE_LANE_MAP;
const canvas = element<HTMLCanvasElement>('view');
const status = element('status');
const app = createAppScene(canvas);
const { scene, renderer } = app;
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight, false);
scene.fog = null;
app.hemi.intensity = 1.7;
app.keyLight.intensity = 2;

const view = new OverheadCamera(app.camera, map.halfSize);
const walker = new Walker(new WalkMap(map), map.spawns.blue[0]!);
const structures = createStructures(map);
const lanePaths = createLanePaths();
const marker = createMarker();
scene.add(createTerrain(map), structures.group, lanePaths, marker, walker.root);

let following = true;
const minimap = new Minimap(element<HTMLCanvasElement>('minimap'), map, (p) => {
  following = false;
  setWhole(false);
  view.lookAt(p);
});
const controls = createControls(canvas, view, {
  onWalk: (to) => {
    const end = walker.goTo(to);
    if (!end) return;
    marker.position.set(end.x, 0.06, end.z);
    marker.visible = true;
  },
  onPan: () => {
    following = false;
  },
  onFollow: () => {
    following = true;
    setWhole(false);
  },
  isOn: () => !hub.active,
});

const input = new InputMap();
input.attach(window);
const hub = new HubWorld({ canvas, input, home: 'moba' });
let matchSeconds = 0;
let respawnIn = 0;

/** Dead: off to the hub world until the respawn timer ends. */
function die(reason: string): void {
  if (hub.active) return;
  respawnIn = respawnSeconds(matchSeconds);
  hub.enter({ fighter, reason });
  document.body.classList.add('away');
}

function respawn(): void {
  hub.leave();
  if (document.pointerLockElement) document.exitPointerLock();
  document.body.classList.remove('away');
  walker.place(map.spawns.blue[0]!);
  following = true;
  setWhole(false);
}

walker.onLost = () => die('You fell into the void');
element('die').addEventListener('click', () => die('You were defeated'));

const wholeButton = element('whole');
function setWhole(on: boolean): void {
  view.wholeMap = on;
  wholeButton.setAttribute('aria-pressed', String(on));
}
wholeButton.addEventListener('click', () => setWhole(!view.wholeMap));
const pathsButton = element('paths');
pathsButton.addEventListener('click', () => {
  lanePaths.visible = !lanePaths.visible;
  pathsButton.setAttribute('aria-pressed', String(lanePaths.visible));
});

function createMarker(): THREE.Mesh {
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.5, 0.75, 32).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xffe28a })
  );
  ring.visible = false;
  return ring;
}

function createLanePaths(): THREE.Group {
  const group = new THREE.Group();
  const material = new THREE.MeshBasicMaterial({ color: 0xffe28a });
  for (const path of Object.values(map.lanes)) {
    path.forEach((b, i) => {
      const dot = new THREE.Mesh(
        new THREE.CircleGeometry(0.9, 24).rotateX(-Math.PI / 2),
        material
      );
      dot.position.set(b.x, 0.08, b.z);
      group.add(dot);
      const a = path[i - 1];
      if (!a) return;
      const line = new THREE.Mesh(
        new THREE.PlaneGeometry(0.35, Math.hypot(b.x - a.x, b.z - a.z)).rotateX(
          -Math.PI / 2
        ),
        material
      );
      line.position.set((a.x + b.x) / 2, 0.07, (a.z + b.z) / 2);
      line.rotation.y = Math.atan2(b.x - a.x, b.z - a.z);
      group.add(line);
    });
  }
  group.visible = false;
  return group;
}

let fighter: string = FIGHTER_ORDER[0]!;

async function chooseFighter(slug: string): Promise<void> {
  fighter = slug;
  status.textContent = `Loading ${fighterLabel(slug)}…`;
  for (const b of element('fighters').children) {
    b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.slug === slug));
  }
  try {
    if (await walker.setFighter(slug)) status.textContent = '';
  } catch (err) {
    console.error(err);
    status.textContent = `Could not load ${fighterLabel(slug)}.`;
  }
}

async function start(): Promise<void> {
  await loadFighterCatalog();
  for (const slug of FIGHTER_ORDER) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = fighterLabel(slug);
    button.dataset.slug = slug;
    button.addEventListener('click', () => void chooseFighter(slug));
    element('fighters').append(button);
  }
  await Promise.all([
    chooseFighter(FIGHTER_ORDER[0]!),
    structures.ready.catch((err) => {
      console.error(err);
      status.textContent = 'Could not load the tower models.';
    }),
  ]);
}

const CORNERS = [[-1, 1], [1, 1], [1, -1], [-1, -1]] as const;

renderer.setAnimationLoop((time) => {
  app.timer.update(time);
  const dt = Math.min(app.timer.getDelta(), 0.1);
  matchSeconds += dt;
  hub.update(dt, respawnIn);
  if (hub.active) {
    respawnIn -= dt;
    if (respawnIn > 0) {
      renderer.render(hub.scene, hub.camera);
      return;
    }
    respawn();
  }
  controls.update(dt);
  walker.update(dt);
  if (!walker.moving) marker.visible = false;
  if (following) view.lookAt(walker.at);
  view.update();
  const seen = CORNERS.map(([x, y]) => view.pick(x, y)).filter(
    (p): p is Point => p !== null
  );
  minimap.draw(walker.at, seen);
  renderer.render(scene, app.camera);
});

if (import.meta.env.DEV) Object.assign(window, { __moba: { hub, walker } });

void start();
