import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { setSummonManifestForTests } from '../summon/summonManifest';
import {
  DEMO_ROSTER,
  clearDemoDeckCache,
  isDemoSummonSlug,
  isPlayableSummonSlug,
  cardNameToSlug,
  loadDemoDeck,
} from './deck';

const MANIFEST = {
  version: 1,
  models: {
    knight: { glb: '/m/knight.glb' },
    oni: { glb: '/m/oni.glb' },
    air_elemental: { glb: '/m/air.glb' },
    zombie: { glb: '/m/zombie.glb' },
  },
};

const SAMPLE_CARDS = [
  {
    name: 'Knight',
    type: 'Creature — Lightsworn',
    image: '/images/card-images/arts/knight.png',
    flavorText: 'Devotion.',
    token_id: 1,
    _modelSlug: 'knight',
    stats: { attack: '3', defense: '3' },
    hp: { value: '5', color: '#f00', textColor: '#fff' },
    manaCost: { value: '2', color: '#00f', textColor: '#fff' },
  },
  {
    name: 'Oni',
    type: 'Creature — Pyropex',
    image: '/images/card-images/arts/oni.png',
    flavorText: 'Mean.',
    token_id: 2,
    _modelSlug: 'oni',
    stats: { attack: '3', defense: '2' },
    hp: { value: '4', color: '#f00', textColor: '#fff' },
    manaCost: { value: '2', color: '#00f', textColor: '#fff' },
  },
  {
    name: 'Air Elemental',
    type: 'Creature — Windwhisper',
    image: '/images/card-images/arts/air_elemental.png',
    flavorText: 'Wind.',
    token_id: 3,
    _modelSlug: 'air_elemental',
    stats: { attack: '4', defense: '2' },
    hp: { value: '6', color: '#f00', textColor: '#fff' },
    manaCost: { value: '3', color: '#00f', textColor: '#fff' },
  },
  {
    name: 'Zombie',
    type: 'Creature — Zombie',
    image: '/images/card-images/arts/zombie.png',
    flavorText: 'Bite.',
    token_id: 4,
    _modelSlug: 'zombie',
    stats: { attack: '1', defense: '1' },
    hp: { value: '3', color: '#f00', textColor: '#fff' },
    manaCost: { value: '1', color: '#00f', textColor: '#fff' },
  },
  {
    name: 'Some Future Card',
    type: 'Creature',
    image: '/x.png',
    stats: { attack: '1', defense: '1' },
    hp: { value: '1', color: '#f00', textColor: '#fff' },
    manaCost: { value: '1', color: '#00f', textColor: '#fff' },
  },
];

describe('demo deck (Phase I)', () => {
  beforeEach(() => {
    clearDemoDeckCache();
    setSummonManifestForTests(MANIFEST);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        json: async () => SAMPLE_CARDS,
      }))
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    clearDemoDeckCache();
    setSummonManifestForTests(null);
  });

  it('exports demo summons — no playable fighters', () => {
    expect(DEMO_ROSTER.map((r) => r.slug)).toEqual(['zombie']);
    expect(isDemoSummonSlug('water_wizard')).toBe(false);
    expect(isDemoSummonSlug('pepe')).toBe(false);
    expect(isDemoSummonSlug('knight')).toBe(false);
    expect(isDemoSummonSlug('zombie')).toBe(true);
  });

  it('loads only cards with GLB models (content gate) in roster order', async () => {
    const defs = await loadDemoDeck();
    expect(defs).toHaveLength(4);
    // roster first, then any other catalog card that has a model
    expect(defs.map((d) => d.slug)).toEqual([
      'zombie',
      'knight',
      'oni',
      'air_elemental',
    ]);
    expect(defs.every((d) => d.waves?.name)).toBe(true);
    expect(isPlayableSummonSlug('knight')).toBe(true);
    expect(isPlayableSummonSlug('nope')).toBe(false);
  });

  it('sets SummonDef.cost from cardData manaCost values', async () => {
    const defs = await loadDemoDeck();
    const bySlug = Object.fromEntries(defs.map((d) => [d.slug, d]));
    // SAMPLE_CARDS: knight 2, oni 2, air 3, zombie 1
    expect(bySlug.knight?.cost).toBe(2);
    expect(bySlug.oni?.cost).toBe(2);
    expect(bySlug.air_elemental?.cost).toBe(3);
    expect(bySlug.zombie?.cost).toBe(1);
    for (const d of defs) {
      const raw = d.waves.manaCost;
      const one = Array.isArray(raw) ? raw[0] : raw;
      expect(d.cost).toBe(parseInt(one?.value ?? '', 10));
    }
  });

  it('skips preferred roster rows until model exists; appends extra modeled cards', async () => {
    setSummonManifestForTests({
      version: 1,
      models: {
        knight: { glb: '/m/a.glb' },
        zombie: { glb: '/m/z.glb' },
        // future slug only on catalog
        future_slug: { glb: '/m/f.glb' },
      },
    });
    const cards = [
      ...SAMPLE_CARDS,
      {
        name: 'Future Unit',
        type: 'Creature',
        image: '/f.png',
        _modelSlug: 'future_slug',
        stats: { attack: '1', defense: '1' },
        hp: { value: '2', color: '#f00', textColor: '#fff' },
        manaCost: { value: '1', color: '#00f', textColor: '#fff' },
      },
    ];
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        json: async () => cards,
      }))
    );
    const defs = await loadDemoDeck();
    // oni + air skipped (no model); future appended
    expect(defs.map((d) => d.slug)).toEqual([
      'zombie',
      'knight',
      'future_slug',
    ]);
  });

  it('indexes full catalog for lookup, not just demo deck', async () => {
    const { lookupWavesCard } = await import('./deck');
    await loadDemoDeck();
    expect(lookupWavesCard('Knight')?.name).toBe('Knight');
    expect(lookupWavesCard('Some Future Card')?.name).toBe('Some Future Card');
    expect(lookupWavesCard('nope')).toBeNull();
  });

  it('fails if a demo card is missing from cardData', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        json: async () => SAMPLE_CARDS.filter((c) => c.name !== 'Zombie'),
      }))
    );
    await expect(loadDemoDeck()).rejects.toThrow(/missing card for slug "zombie"/i);
  });

  it('cardNameToSlug maps demo names', () => {
    expect(cardNameToSlug('Knight')).toBe('knight');
    expect(cardNameToSlug('Air Elemental')).toBe('air_elemental');
    expect(cardNameToSlug('Zombie')).toBe('zombie');
  });
});
