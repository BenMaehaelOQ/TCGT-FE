/** A fighter in the hub: the player's own or another visitor's. */
import * as THREE from 'three';
import { CharacterRig } from '../../game/src/model/CharacterRig';
import { getFighterDef } from '../../game/src/model/fighterRegistry';
import type { HomeGame, Motion } from './link';

/** The running clip looks right at about this speed. */
const RUN_CLIP_SPEED = 10.9;
export const HOME_COLOR: Record<HomeGame, string> = {
  arena: '#ffb454',
  moba: '#5ec8ff',
  visit: '#9be37a',
};
const HOME_NAME: Record<HomeGame, string> = {
  arena: 'From the Arena',
  moba: 'From the MOBA',
  visit: 'Just visiting',
};

export class Avatar {
  readonly root = new THREE.Group();
  /** Stands in until the model is there. */
  private readonly standIn: THREE.Mesh;
  private rig: CharacterRig | null = null;
  private slug = '';
  private label: THREE.Sprite | null = null;

  constructor(from: HomeGame, named: boolean) {
    this.standIn = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.4, 1, 4, 12).translate(0, 0.9, 0),
      new THREE.MeshLambertMaterial({ color: HOME_COLOR[from] })
    );
    this.root.add(this.standIn);
    if (named) {
      this.label = createLabel(HOME_NAME[from], HOME_COLOR[from]);
      this.root.add(this.label);
    }
  }

  async setFighter(slug: string): Promise<void> {
    if (slug === this.slug) return;
    this.slug = slug;
    const def = getFighterDef(slug);
    if (!def) return;
    const rig = new CharacterRig(def);
    try {
      await rig.load(def, { suite: 'full', castShadow: false });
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
    this.standIn.visible = false;
    this.root.add(rig.root);
  }

  animate(dt: number, motion: Motion, speed: number): void {
    const { rig } = this;
    if (!rig) return;
    const run = rig.hasClip('RunFast') ? 'RunFast' : 'Walking';
    const key =
      motion === 'run'
        ? run
        : motion === 'air' && rig.hasClip('Fall')
          ? 'Fall'
          : motion === 'drive' && rig.hasClip('CrouchIdle')
            ? 'CrouchIdle'
            : 'Idle';
    rig.applyClip({
      key,
      loop: true,
      timeScale: motion === 'run' ? Math.max(0.5, speed / RUN_CLIP_SPEED) : 1,
    });
    rig.update(dt);
  }

  private dropRig(): void {
    if (!this.rig) return;
    this.root.remove(this.rig.root);
    this.rig.dispose();
    this.rig = null;
  }

  dispose(): void {
    this.slug = '';
    this.dropRig();
    this.standIn.geometry.dispose();
    (this.standIn.material as THREE.Material).dispose();
    this.label?.material.map?.dispose();
    this.label?.material.dispose();
    this.root.removeFromParent();
  }
}

function createLabel(text: string, color: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 80;
  const c = canvas.getContext('2d')!;
  c.fillStyle = 'rgb(16 10 32 / 75%)';
  c.fillRect(0, 0, 384, 80);
  c.fillStyle = color;
  c.font = '600 44px system-ui, sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(text, 192, 42, 360);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, fog: false }));
  sprite.scale.set(2.4, 0.5, 1);
  sprite.position.y = 2.7;
  return sprite;
}
