import { describe, it, expect, beforeEach } from 'vitest';
import {
  getSummonFighterDef,
  hasSummonModel,
  missingDemoModels,
  resolveSummonSlug,
  setSummonManifestForTests,
} from './summonManifest';

const SAMPLE = {
  version: 1,
  aliases: {
    risen: 'zombie',
    undead: 'zombie',
  },
  models: {
    knight: {
      glb: '/game/models/fighters/knight/model.glb',
      animFiles: { idle: '/game/models/fighters/knight/anims/idle.glb' },
    },
    oni: {
      glb: '/game/models/fighters/oni/model.glb',
      animFiles: { idle: '/game/models/fighters/oni/anims/idle.glb' },
    },
    air_elemental: {
      glb: '/game/models/fighters/air_elemental/model.glb',
      animFiles: { idle: '/game/models/fighters/air_elemental/anims/idle.glb' },
    },
    zombie: {
      glb: '/game/models/fighters/zombie/model.glb',
      animFiles: { idle: '/game/models/fighters/zombie/anims/idle.glb' },
    },
  },
};

describe('summonManifest (Phase I+)', () => {
  beforeEach(() => {
    setSummonManifestForTests(SAMPLE);
  });

  it('resolves death/field aliases to zombie', () => {
    expect(resolveSummonSlug('zombie')).toBe('zombie');
    expect(resolveSummonSlug('risen')).toBe('zombie');
    expect(resolveSummonSlug('undead')).toBe('zombie');
    expect(resolveSummonSlug('knight')).toBe('knight');
  });

  it('hasSummonModel follows aliases', () => {
    expect(hasSummonModel('zombie')).toBe(true);
    expect(hasSummonModel('risen')).toBe(true);
    expect(hasSummonModel('oni')).toBe(true);
    expect(hasSummonModel('nope')).toBe(false);
  });

  it('getSummonFighterDef returns zombie model', () => {
    const def = getSummonFighterDef('risen');
    expect(def).not.toBeNull();
    expect(def!.id).toBe('zombie');
    expect(def!.modelUrl).toContain('/zombie/');
  });

  it('missingDemoModels empty when roster models present', () => {
    expect(missingDemoModels()).toEqual([]);
  });

  it('missingDemoModels lists gaps', () => {
    setSummonManifestForTests({
      version: 1,
      models: {
        knight: SAMPLE.models.knight,
        // zombie missing
      },
    });
    expect(missingDemoModels()).toEqual(['zombie']);
  });
});
