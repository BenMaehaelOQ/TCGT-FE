import { describe, expect, it, vi } from 'vitest';
import { matchAssetUrls, preloadGlbs } from './matchPreload';

// The real module fetches the Draco decoder on import
vi.mock('../model/glbCache', () => ({ loadGltf: vi.fn() }));

describe('match preload', () => {
  it('lists each fighter pack once, without the unused casual walk', () => {
    const urls = matchAssetUrls(['mumu', 'mumu'], []);
    expect(new Set(urls).size).toBe(urls.length);
    expect(urls.some((u) => u.endsWith('/anims/runFast.glb'))).toBe(true);
    expect(urls.some((u) => u.endsWith('/anims/walk.glb'))).toBe(true);
    expect(urls.some((u) => u.endsWith('/anims/casualWalk.glb'))).toBe(false);
  });

  it('finishes at 1 even when a file is missing', async () => {
    const seen: number[] = [];
    await preloadGlbs(['a', 'bad', 'c'], (f) => seen.push(f), (u) =>
      u === 'bad' ? Promise.reject(new Error('404')) : Promise.resolve()
    );
    expect(seen[0]).toBe(0);
    expect(seen.at(-1)).toBe(1);
  });
});
