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

let leaving: Promise<void> | null = null;

/**
 * Touch: hide the browser's bars, and lock landscape where allowed.
 * Must be called from a tap. iPhone Safari has no page fullscreen, so there
 * this does nothing.
 */
export async function enterFullscreen(): Promise<void> {
  const page = document.documentElement;
  if (!isTouchDevice() || typeof page.requestFullscreen !== 'function') return;
  try {
    await leaving; // a quick pause → resume would otherwise end up windowed
    if (!document.fullscreenElement) {
      await page.requestFullscreen({ navigationUI: 'hide' });
    }
    await (screen.orientation as LockableOrientation | undefined)?.lock?.(
      'landscape'
    );
  } catch {
    /* refused — the rotate gate still covers portrait */
  }
}

/** Touch: bring the browser's bars back. */
export function leaveFullscreen(): void {
  if (!isTouchDevice() || !document.fullscreenElement) return;
  leaving = document
    .exitFullscreen()
    .catch(() => undefined)
    .finally(() => {
      leaving = null;
    });
}
