import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** Minimal fullscreen-capable phone. */
function stubPhone(opts: { fullscreen: boolean; lock: boolean }) {
  const doc = {
    fullscreenElement: null as object | null,
    documentElement: {} as Record<string, unknown>,
    exitFullscreen: vi.fn(async () => {
      await Promise.resolve();
      doc.fullscreenElement = null;
    }),
  };
  const request = vi.fn(async () => {
    doc.fullscreenElement = doc.documentElement;
  });
  if (opts.fullscreen) doc.documentElement.requestFullscreen = request;
  const lock = vi.fn(async () => undefined);
  vi.stubGlobal('document', doc);
  vi.stubGlobal('window', {
    location: { search: '?touch=1' },
  });
  vi.stubGlobal('screen', { orientation: opts.lock ? { lock } : {} });
  return { doc, request, lock };
}

describe('touch fullscreen', () => {
  beforeEach(() => vi.resetModules());
  afterEach(() => vi.unstubAllGlobals());

  it('goes fullscreen and locks landscape', async () => {
    const { doc, lock } = stubPhone({ fullscreen: true, lock: true });
    const t = await import('./touchDevice');
    await t.enterFullscreen();
    expect(doc.fullscreenElement).not.toBeNull();
    expect(lock).toHaveBeenCalledWith('landscape');
  });

  it('works without orientation lock (iPad)', async () => {
    const { doc } = stubPhone({ fullscreen: true, lock: false });
    const t = await import('./touchDevice');
    await t.enterFullscreen();
    expect(doc.fullscreenElement).not.toBeNull();
  });

  it('does nothing where the page cannot go fullscreen (iPhone)', async () => {
    stubPhone({ fullscreen: false, lock: false });
    const t = await import('./touchDevice');
    await expect(t.enterFullscreen()).resolves.toBeUndefined();
    expect(() => t.leaveFullscreen()).not.toThrow();
  });

  it('is fullscreen again after a quick pause and resume', async () => {
    const { doc, request } = stubPhone({ fullscreen: true, lock: true });
    const t = await import('./touchDevice');
    await t.enterFullscreen();
    t.leaveFullscreen();
    await t.enterFullscreen();
    expect(request).toHaveBeenCalledTimes(2);
    expect(doc.fullscreenElement).not.toBeNull();
  });
});
