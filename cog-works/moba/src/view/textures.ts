/** Arena textures used on the map. */
import * as THREE from 'three';
import { getMapPalette } from '../../../game/src/world/mapPalette';
import { notifyTextureReady } from '../../../game/src/world/surfaceMaterial';

const chunk = (palette: string, file: string) =>
  `/game/images/map-palettes/${palette}/chunks/${file}.webp`;

export const textureUrl = {
  jungle: chunk('abyss_tide', 'ground_c'),
  lane: chunk('brass_foundry', 'ground_b'),
  river: chunk('coral_shoal', 'wet_a'),
  base: chunk('abyss_tide', 'stone_a'),
  wallTop: chunk('abyss_tide', 'ground_a'),
} as const;

const loader = new THREE.TextureLoader();

export function loadTexture(url: string): THREE.Texture;
export function loadTexture(url: string | undefined): THREE.Texture | null;
export function loadTexture(url: string | undefined): THREE.Texture | null {
  if (!url) return null;
  const texture = loader.load(url, notifyTextureReady);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

export const PALETTE_FOR_WALLS = getMapPalette('abyss_tide');
