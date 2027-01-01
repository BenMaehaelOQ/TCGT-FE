import {
  canLockLandscape,
  enterFullscreen,
  isTouchDevice,
} from '../input/touchDevice';

/**
 * Landscape-only on touch devices. Locks the screen where the browser allows
 * it; elsewhere (iOS) a full-screen gate covers the game until it is turned.
 */
export function attachRotateGate(
  host: HTMLElement,
  onPortrait: () => void
): void {
  if (!isTouchDevice()) return;

  const gate = document.createElement('div');
  gate.id = 'rotate-gate';
  gate.setAttribute('role', 'alert');
  gate.innerHTML = `
    <svg viewBox="0 0 64 64" width="72" height="72" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <rect x="6" y="22" width="52" height="28" rx="5"/>
      <path d="M24 13a14 14 0 0 1 20 1"/><path d="M45 7v8h-8"/>
    </svg>
    <p class="rotate-title">Turn your phone sideways</p>
    ${canLockLandscape() ? '<p class="rotate-sub">or tap to switch</p>' : ''}
  `;
  gate.addEventListener('click', () => void enterFullscreen());
  host.appendChild(gate);

  // Capture: the enter button stops propagation.
  document.addEventListener(
    'click',
    (e) => {
      if ((e.target as HTMLElement | null)?.closest?.('#cs-enter')) {
        void enterFullscreen();
      }
    },
    true
  );

  const portrait = window.matchMedia('(orientation: portrait)');
  portrait.addEventListener('change', () => {
    if (portrait.matches) onPortrait();
  });
}
