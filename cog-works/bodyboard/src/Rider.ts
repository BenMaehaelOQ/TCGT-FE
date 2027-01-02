/** One of the games' fighters lying on a bodyboard. Forward is +z, up is +y. */
import * as THREE from 'three';
import { CharacterRig } from '../../game/src/model/CharacterRig';
import { getFighterDef } from '../../game/src/model/fighterRegistry';

const BOARD_LONG = 1.12;
const BOARD_WIDE = 0.56;

type Aim = readonly [bone: string, child: string, x: number, y: number, z: number];

/** Where each limb points, in the rider's own axes. The left side is +x. */
const PRONE: Aim[] = [
  ['Spine02', 'Spine01', 0, 0.12, 1],
  ['Spine01', 'Spine', 0, 0.3, 1],
  ['Spine', 'neck', 0, 0.42, 1],
  ['neck', 'Head', 0, 0.9, 1],
  ['Head', 'head_end', 0, 1, 0.35],
  ['LeftArm', 'LeftForeArm', 0.55, -0.35, 0.75],
  ['LeftForeArm', 'LeftHand', -0.25, -0.12, 1],
  ['RightArm', 'RightForeArm', -0.55, -0.35, 0.75],
  ['RightForeArm', 'RightHand', 0.25, -0.12, 1],
  ['LeftUpLeg', 'LeftLeg', 0.16, -0.06, -1],
  ['RightUpLeg', 'RightLeg', -0.16, -0.06, -1],
  ['LeftLeg', 'LeftFoot', 0.05, 0.25, -1],
  ['RightLeg', 'RightFoot', -0.05, 0.25, -1],
  ['LeftFoot', 'LeftToeBase', 0.1, 0.1, -1],
  ['RightFoot', 'RightToeBase', -0.1, 0.1, -1],
];

export class Rider {
  readonly root = new THREE.Group();
  private readonly lying = new THREE.Group();
  private readonly standIn: THREE.Mesh;
  private rig: CharacterRig | null = null;
  private bones = new Map<string, THREE.Object3D>();
  private slug = '';

  constructor() {
    this.standIn = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.2, 1.1, 4, 12).rotateX(Math.PI / 2).translate(0, 0.25, -0.2),
      new THREE.MeshLambertMaterial({ color: 0x2f8f6b })
    );
    this.lying.rotation.x = Math.PI / 2;
    this.lying.position.set(0, 0.19, -1.05);
    this.root.add(createBoard(), this.standIn, this.lying);
  }

  async setFighter(slug: string): Promise<void> {
    if (slug === this.slug) return;
    this.slug = slug;
    const def = getFighterDef(slug);
    if (!def) return;
    const rig = new CharacterRig(def);
    try {
      await rig.load(def, { suite: 'idle', castShadow: false });
    } catch (err) {
      console.error(err);
      rig.dispose();
      return;
    }
    if (this.slug !== slug) {
      rig.dispose();
      return;
    }
    this.dropRig();
    this.rig = rig;
    this.lying.add(rig.root);
    this.standIn.visible = false;
    this.bones = new Map();
    rig.root.traverse((o) => {
      if (!this.bones.has(o.name)) this.bones.set(o.name, o);
      // Bent far from its rest shape, so its bounds no longer hold
      o.frustumCulled = false;
    });
    this.pose(0, 0, 0, 0);
  }

  /** `kick` swings the legs, `tuck` pulls the rider in, `limp` lets go. */
  pose(time: number, kick: number, tuck: number, limp: number): void {
    if (!this.rig) return;
    this.root.updateWorldMatrix(true, true);
    const swing = Math.sin(time * 11) * 0.28 * kick;
    for (const [name, child, x, y, z] of PRONE) {
      let dy = y;
      let dx = x;
      const side = name.startsWith('Left') ? 1 : name.startsWith('Right') ? -1 : 0;
      if (name.endsWith('Leg')) dy += side * swing + (name.endsWith('UpLeg') ? -0.25 : 1.1) * tuck;
      if (limp && side) {
        dx += side * limp * 0.9;
        dy += Math.sin(time * 9 + side + z) * limp * 0.7;
      }
      this.aim(name, child, dx, dy, z);
    }
  }

  private readonly from = new THREE.Vector3();
  private readonly to = new THREE.Vector3();
  private readonly qa = new THREE.Quaternion();
  private readonly qb = new THREE.Quaternion();

  /** Turn a bone so that its child lies in the given direction. */
  private aim(name: string, childName: string, x: number, y: number, z: number): void {
    const bone = this.bones.get(name);
    const child = this.bones.get(childName);
    if (!bone?.parent || !child) return;
    bone.updateWorldMatrix(false, true);
    this.from.setFromMatrixPosition(child.matrixWorld);
    this.from.sub(this.to.setFromMatrixPosition(bone.matrixWorld)).normalize();
    this.to.set(x, y, z).normalize().applyQuaternion(this.root.getWorldQuaternion(this.qa));
    this.qa.setFromUnitVectors(this.from, this.to);
    bone.getWorldQuaternion(this.qb).premultiply(this.qa);
    bone.parent.getWorldQuaternion(this.qa).invert();
    bone.quaternion.copy(this.qa.multiply(this.qb));
    bone.updateWorldMatrix(false, true);
  }

  private dropRig(): void {
    if (!this.rig) return;
    this.rig.root.removeFromParent();
    this.rig.dispose();
    this.rig = null;
  }

  dispose(): void {
    this.slug = '';
    this.dropRig();
  }
}

/** Square nose, widest a third back, crescent tail. */
function createBoard(): THREE.Group {
  const outline = (grow: number) => {
    const w = BOARD_WIDE / 2 + grow;
    const l = BOARD_LONG / 2 + grow;
    const s = new THREE.Shape();
    s.moveTo(-w * 0.55, l);
    s.lineTo(w * 0.55, l);
    s.bezierCurveTo(w * 0.95, l * 0.7, w * 1.05, l * 0.3, w, 0);
    s.lineTo(w * 0.8, -l);
    s.quadraticCurveTo(0, -l * 0.84, -w * 0.8, -l);
    s.lineTo(-w, 0);
    s.bezierCurveTo(-w * 1.05, l * 0.3, -w * 0.95, l * 0.7, -w * 0.55, l);
    return s;
  };
  const board = new THREE.Group();
  const slab = (grow: number, depth: number, y: number, color: number) => {
    const g = new THREE.ExtrudeGeometry(outline(grow), {
      depth,
      bevelEnabled: true,
      bevelSize: 0.012,
      bevelThickness: 0.012,
      bevelSegments: 2,
      curveSegments: 8,
    });
    // Drawn flat in x and y: y becomes forward, depth becomes up
    g.rotateX(Math.PI / 2).translate(0, y, 0);
    const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color }));
    board.add(m);
  };
  slab(0, 0.03, 0.06, 0xffc928);
  slab(0.006, 0.014, 0.03, 0xf2f4ee);
  slab(-0.004, 0.012, 0.014, 0xe0442e);
  const stripe = new THREE.Mesh(
    new THREE.BoxGeometry(0.07, 0.006, BOARD_LONG * 0.92).translate(0, 0.074, 0.02),
    new THREE.MeshLambertMaterial({ color: 0xe0442e })
  );
  board.add(stripe);
  return board;
}
