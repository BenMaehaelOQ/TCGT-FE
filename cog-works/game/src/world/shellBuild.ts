/**
 * Arena presentation: floor shells + vertical shells (free-plan + easement).
 * Single entry: buildArenaMesh / disposeArenaMesh.
 */
import * as THREE from 'three';
import type { DungeonMap } from './dungeonTypes';
import { makeShellBucket } from './shellMesh';
import { appendWalkPadFloorToShell } from './shellFloorPads';
import { ensureWalkableUnderShellLips } from './shellWalkExpand';
import { createSurfaceMaterial, notifyTextureReady } from './surfaceMaterial';
import {
  getMapPalette,
  paletteForSeed,
  type MapPalette,
} from './mapPalette';
import {
  countArenaTris,
  logArenaBudget,
} from './presentationBudget';
import { extrudeAlongWallFreePlan } from './shellPaths';
import {
  buildSurfaceCollisionWorld,
  setActiveSurfaceCollision,
  tagArenaCollisionSurfaces,
} from './surfaceCollision';
import { isHy5ShipMap } from '../dungeonHy5/ship';
import { buildHy5Arena } from './hy5Arena';
import { buildTrainingRoomArena, isTrainingRoomMap } from './trainingRoom';

const texLoader = new THREE.TextureLoader();
const texCache = new Map<string, THREE.Texture>();
/** Target mean luminance (0–255) after normalize — keep floors readable under ACES. */
const ALBEDO_TARGET_LUM = 120;

function loadAlbedo(url: string | undefined): THREE.Texture | null {
  if (!url) return null;
  let t = texCache.get(url);
  if (t) return t;
  t = texLoader.load(
    url,
    (tex) => {
      normalizeAlbedoBrightness(tex, ALBEDO_TARGET_LUM);
      tex.needsUpdate = true;
      notifyTextureReady(tex);
    },
    undefined,
    () => {
      /* 404 — materials stay grey */
    }
  );
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  texCache.set(url, t);
  return t;
}

/**
 * Lift dark fal albedos so slopes/ground read. Coral (already bright) barely moves.
 */
function normalizeAlbedoBrightness(
  tex: THREE.Texture,
  targetLum: number
): void {
  const img = tex.image as
    | HTMLImageElement
    | ImageBitmap
    | HTMLCanvasElement
    | undefined;
  if (!img || typeof document === 'undefined') return;
  const w =
    'width' in img
      ? (img as HTMLImageElement).width || (img as ImageBitmap).width
      : 0;
  const h =
    'height' in img
      ? (img as HTMLImageElement).height || (img as ImageBitmap).height
      : 0;
  if (!w || !h) return;

  const canvas = document.createElement('canvas');
  // Downsample for mean; full res for rewrite
  const sw = Math.min(w, 128);
  const sh = Math.min(h, 128);
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;
  ctx.drawImage(img as CanvasImageSource, 0, 0, w, h);

  // Mean lum on downsample
  const sample = document.createElement('canvas');
  sample.width = sw;
  sample.height = sh;
  const sctx = sample.getContext('2d', { willReadFrequently: true });
  if (!sctx) return;
  sctx.drawImage(canvas, 0, 0, sw, sh);
  const data = sctx.getImageData(0, 0, sw, sh).data;
  let sum = 0;
  const n = sw * sh;
  for (let i = 0; i < data.length; i += 4) {
    sum += 0.299 * data[i]! + 0.587 * data[i + 1]! + 0.114 * data[i + 2]!;
  }
  const mean = sum / n;
  if (!(mean > 1) || mean >= targetLum * 0.92) {
    // Already bright enough (e.g. coral sand ~243)
    return;
  }
  const gain = Math.min(4.5, targetLum / mean);

  const full = ctx.getImageData(0, 0, w, h);
  const d = full.data;
  for (let i = 0; i < d.length; i += 4) {
    d[i] = Math.min(255, (d[i]! * gain) | 0);
    d[i + 1] = Math.min(255, (d[i + 1]! * gain) | 0);
    d[i + 2] = Math.min(255, (d[i + 2]! * gain) | 0);
  }
  ctx.putImageData(full, 0, 0);
  tex.image = canvas;
}

/**
 * Arena presentation — free-plan dual wall-skirt shell + welded walk pads.
 *
 * Plan: lips → free-plan → resolve (classify once) → finalize once → extrude.
 * Section: face ──1×1 u⁵──► B; walk pads into wall bucket.
 * Hard drops = freefall cliffs. No side-fin connectors.
 * Contract: vault/Project/shell-contract-v0.21.md
 */
export function buildArenaMesh(
  dungeon: DungeonMap,
  palette?: MapPalette
): THREE.Group {
  const pal = palette ?? paletteForSeed(dungeon.seed);

  // —— Training room: 100 m cube + stepped pads (mesh-authoritative) ——
  if (isTrainingRoomMap(dungeon)) {
    return buildTrainingRoomArena(dungeon, pal, {
      loadAlbedo,
      addShrineBeacon,
      addSpawnRing,
    });
  }

  // —— Ship: pure hy5 continuous mesh + Rapier Trimesh (every face) ——
  if (isHy5ShipMap(dungeon)) {
    const hy5Root = buildHy5Arena(dungeon, pal, {
      loadAlbedo,
      addShrineBeacon,
      addSpawnRing,
    });
    if (hy5Root) return hy5Root;
    console.warn('[arena] hy5 mesh failed — empty arena');
    const empty = new THREE.Group();
    empty.name = 'arena';
    empty.userData.worldMode = 'hy5-failed';
    return empty;
  }

  // —— Toys / offline only: free-plan shell (mapGen not on ship) ——
  const root = new THREE.Group();
  root.name = 'arena';
  root.userData.mapPaletteId = pal.id;
  root.userData.worldMode = 'legacy-solid';

  // —— Free-plan shell: walls + freefall cliffs, then walk pads into wall mesh ——
  const wallBucket = makeShellBucket();
  const cliffBucket = makeShellBucket();
  const { panels: wallPanels } = extrudeAlongWallFreePlan(dungeon, {
    wall: wallBucket,
    cliff: cliffBucket,
  });
  // Free-plan can bow over void/wall — paint interior under lips walkable so
  // floor pads exist to meet skirt B (chunk gaps were non-walkable cells).
  ensureWalkableUnderShellLips(dungeon, wallBucket, cliffBucket);
  // Heightfield cell pads welded to curtain B (same buffer / material as skirts)
  appendWalkPadFloorToShell(dungeon, wallBucket);

  const addShellMesh = (
    bucket: ReturnType<typeof makeShellBucket>,
    name: string,
    mat: THREE.Material
  ) => {
    if (!bucket.indices.length) return;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(bucket.positions, 3)
    );
    geo.setAttribute(
      'uv',
      new THREE.Float32BufferAttribute(bucket.uvs, 2)
    );
    geo.setIndex(bucket.indices);
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = name;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = true;
    mesh.userData.collidable = true;
    root.add(mesh);
  };

  // Walls + walk pads: wall rock. Cliffs: cliff rock.
  addShellMesh(
    wallBucket,
    'arena-shell-wall',
    createSurfaceMaterial(loadAlbedo, pal, 'wall')
  );
  addShellMesh(
    cliffBucket,
    'arena-shell-cliff',
    createSurfaceMaterial(loadAlbedo, pal, 'cliff')
  );
  // Compatibility name for tools that look for arena-shell
  if (cliffBucket.indices.length || wallBucket.indices.length) {
    const tag = new THREE.Group();
    tag.name = 'arena-shell';
    root.add(tag);
  }

  addShrineBeacon(root, dungeon.waterCenter, pal.accents.shrineWater, 'water');
  addShrineBeacon(root, dungeon.fireCenter, pal.accents.shrineFire, 'fire');
  addSpawnRing(root, dungeon.playerSpawn, pal.accents.spawnPlayer);
  addSpawnRing(root, dungeon.opponentSpawn, pal.accents.spawnRival);

  // Shell wall (skirts + pads) + cliffs = surface collision terrain
  // Same WallPanel[] as extrude bake — no second free-plan sample (review #8)
  tagArenaCollisionSurfaces(root);
  setActiveSurfaceCollision(
    buildSurfaceCollisionWorld(dungeon, root, wallPanels)
  );

  logArenaBudget(countArenaTris(root), {
    seed: dungeon.seed,
    paletteId: pal.id,
  });

  return root;
}

/** @deprecated use paletteForSeed / getMapPalette */
export function defaultArenaPalette(): MapPalette {
  return getMapPalette('abyss_tide');
}

function addShrineBeacon(
  root: THREE.Group,
  pos: { x: number; y: number; z: number },
  color: number,
  name: string
): void {
  const light = new THREE.PointLight(color, 1.4, 18, 2);
  light.position.set(pos.x, pos.y + 2.2, pos.z);
  light.name = `shrine-light-${name}`;
  root.add(light);

  const orb = new THREE.Mesh(
    new THREE.SphereGeometry(0.35, 16, 12),
    new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: 0.8,
      roughness: 0.4,
    })
  );
  orb.position.set(pos.x, pos.y + 1.8, pos.z);
  root.add(orb);
}

function addSpawnRing(
  root: THREE.Group,
  pos: { x: number; y: number; z: number },
  color: number
): void {
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.7, 0.85, 32),
    new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
    })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(pos.x, pos.y + 0.05, pos.z);
  root.add(ring);
}

export function disposeArenaMesh(root: THREE.Object3D): void {
  setActiveSurfaceCollision(null);
  const geos = new Set<THREE.BufferGeometry>();
  const mats = new Set<THREE.Material>();
  const take = (mesh: THREE.Mesh) => {
    if (mesh.geometry) geos.add(mesh.geometry);
    const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of list) if (m) mats.add(m);
  };
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh) take(mesh);
  });
  // hy5 collision twins live on userData (not in scene graph)
  for (const key of [
    'hy5CollisionMesh',
    'hy5CollisionFloorMesh',
    'hy5CollisionWallMesh',
  ] as const) {
    const coll = root.userData[key] as THREE.Mesh | undefined;
    if (coll?.isMesh) take(coll);
  }
  for (const g of geos) g.dispose();
  for (const m of mats) m.dispose();
}
