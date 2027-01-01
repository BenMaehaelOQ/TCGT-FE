/**
 * Touch-first device policy + the browser calls that differ there.
 * A laptop with a touchscreen still has a fine primary pointer, so it stays on
 * the keyboard/mouse path. `?touch=1` forces the touch UI for desktop testing.
 */
let cached: boolean | null = null;

export function isTouchDevice(): boolean {
  if (cached != null) return cached;
  if (typeof window === 'undefined') return false;
  cached =
    new URLSearchParams(window.location.search).get('touch') === '1' ||
    window.matchMedia?.('(pointer: coarse)').matches === true;
  return cached;
}

/** Mouse-look capture. No-op on touch (iOS Safari has no pointer lock at all). */
export function lockPointer(el: HTMLElement): void {
  if (isTouchDevice() || typeof el.requestPointerLock !== 'function') return;
  // Resolves to undefined in older browsers; rejects if the tab lost focus.
  void Promise.resolve(el.requestPointerLock()).catch(() => undefined);
}

export function unlockPointer(): void {
  if (document.pointerLockElement) document.exitPointerLock();
}

type LockableOrientation = ScreenOrientation & {
  lock?: (o: 'landscape') => Promise<void>;
};

/** True where the page may rotate the screen itself (Android; not iOS). */
export function canLockLandscape(): boolean {
  return (
    typeof document.documentElement.requestFullscreen === 'function' &&
    typeof (screen.orientation as LockableOrientation | undefined)?.lock ===
      'function'
  );
}

/** Fullscreen + landscape lock. Must be called from a tap. */
export async function enterLandscape(): Promise<void> {
  if (!isTouchDevice() || !canLockLandscape()) return;
  try {
    if (!document.fullscreenElement) {
      await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    }
    await (screen.orientation as LockableOrientation).lock?.('landscape');
  } catch {
    /* refused — the rotate gate still covers portrait */
  }
}
