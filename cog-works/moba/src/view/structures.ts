/** Towers and cores, standing in with the arena's spell props. */
import * as THREE from 'three';
import { loadGltf } from '../../../game/src/model/glbCache';
import type { MobaMap, Structure, StructureKind, Team } from '../map';

export const TEAM_COLOR: Record<Team, number> = { blue: 0x3f9dff, red: 0xff4f5e };

/** GUESS: stand-in models and heights until the MOBA has its own. */
const MODEL: Record<StructureKind, { url: string; height: number }> = {
  tower: { url: '/game/models/abilities/lightning_totem.glb', height: 7 },
  core: { url: '/game/models/abilities/fire_core_orb.glb', height: 6.5 },
};

export function createStructures(map: MobaMap): {
  group: THREE.Group;
  ready: Promise<void>;
} {
  const group = new THREE.Group();
  for (const s of map.structures) group.add(createFoot(s));
  const kinds = Object.keys(MODEL) as StructureKind[];
  const ready = Promise.all(
    kinds.map(async (kind) => {
      const model = (await loadGltf(MODEL[kind].url)).scene;
      for (const team of ['blue', 'red'] as const) {
        const places = map.structures.filter((s) => s.kind === kind && s.team === team);
        group.add(...instances(model, MODEL[kind].height, places, TEAM_COLOR[team]));
      }
    })
  ).then(() => undefined);
  return { group, ready };
}

/** The solid base: exactly as wide as the area that blocks walking. */
function createFoot(s: Structure): THREE.Object3D {
  const foot = new THREE.Group();
  foot.position.set(s.x, 0, s.z);
  const plinth = new THREE.Mesh(
    new THREE.CylinderGeometry(s.r * 0.92, s.r, 0.5, 24),
    new THREE.MeshLambertMaterial({ color: 0x59616e })
  );
  plinth.position.y = 0.25;
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(s.r + 0.15, s.r + 0.6, 40).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      color: TEAM_COLOR[s.team],
      transparent: true,
      opacity: 0.85,
    })
  );
  ring.position.y = 0.04;
  foot.add(plinth, ring);
  return foot;
}

function instances(
  model: THREE.Object3D,
  height: number,
  places: readonly Structure[],
  color: number
): THREE.InstancedMesh[] {
  model.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model);
  const scale = height / (box.max.y - box.min.y);
  const fit = new THREE.Matrix4()
    .makeScale(scale, scale, scale)
    .multiply(new THREE.Matrix4().makeTranslation(0, -box.min.y, 0));
  const out: THREE.InstancedMesh[] = [];
  model.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const material = (o.material as THREE.MeshStandardMaterial).clone();
    // The props look the same for both teams, so tint them
    material.color.set(color).lerp(new THREE.Color(0xffffff), 0.35);
    material.emissive = new THREE.Color(color);
    material.emissiveMap = null;
    material.emissiveIntensity = 0.3;
    const mesh = new THREE.InstancedMesh(o.geometry, material, places.length);
    places.forEach((s, i) => {
      const m = new THREE.Matrix4()
        .makeTranslation(s.x, 0.5, s.z)
        .multiply(fit)
        .multiply(o.matrixWorld);
      mesh.setMatrixAt(i, m);
    });
    mesh.frustumCulled = false;
    out.push(mesh);
  });
  return out;
}
