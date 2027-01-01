import { getFighterDef, type FighterDef } from '../model/fighterRegistry';
import { loadGltf } from '../model/glbCache';
import { getSummonFighterDef, resolveSummonSlug } from '../summon/summonManifest';

/** Model + every animation pack the rig will bind. */
function packUrls(def: FighterDef | null): string[] {
  if (!def) return [];
  // The rig skips casualWalk when it has walk (both map to Walking)
  const anims = Object.entries(def.animFiles)
    .filter(([k]) => !(k === 'casualWalk' && def.animFiles.walk))
    .map(([, url]) => url);
  return [def.modelUrl, ...anims].filter((u): u is string => !!u);
}

/** Every GLB a match needs: both fighters and the summons in the deck. */
export function matchAssetUrls(
  fighters: readonly string[],
  summonSlugs: readonly string[]
): string[] {
  return [
    ...new Set([
      ...fighters.flatMap((s) => packUrls(getFighterDef(s))),
      ...summonSlugs.flatMap((s) =>
        packUrls(getSummonFighterDef(resolveSummonSlug(s)))
      ),
    ]),
  ];
}

/**
 * Load everything into the shared GLB cache, reporting 0..1. A missing file
 * counts as done: the rig already copes without a clip.
 */
export async function preloadGlbs(
  urls: readonly string[],
  onProgress: (fraction: number) => void,
  load: (url: string) => Promise<unknown> = loadGltf
): Promise<void> {
  let done = 0;
  onProgress(urls.length ? 0 : 1);
  await Promise.all(
    urls.map(async (url) => {
      try {
        await load(url);
      } catch (err) {
        console.warn('[preload] failed', url, err);
      }
      onProgress(++done / urls.length);
    })
  );
}
