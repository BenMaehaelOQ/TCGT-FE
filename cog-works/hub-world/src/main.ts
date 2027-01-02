/**
 * The hub world on its own page, without a match and without a clock.
 * `?at=shop` starts in the card shop, `?at=barrel` in the bodyboarding game.
 */
import { createAppScene } from '../../game/src/app/scene';
import { InputMap } from '../../game/src/input/InputMap';
import { FIGHTER_ORDER, loadFighterCatalog } from '../../game/src/model/fighterRegistry';
import { HubWorld } from '.';

const canvas = document.getElementById('view') as HTMLCanvasElement;
const { renderer, timer } = createAppScene(canvas);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight, false);

const input = new InputMap();
input.attach(window);
const hub = new HubWorld({ canvas, input, home: 'visit' });

const at = new URLSearchParams(window.location.search).get('at');
await loadFighterCatalog();
hub.enter({
  fighter: FIGHTER_ORDER[0]!,
  reason: 'Keauhou Shopping Center',
  start: at === 'shop' || at === 'barrel' ? at : 'lot',
});
renderer.setAnimationLoop((time) => {
  timer.update(time);
  hub.update(Math.min(timer.getDelta(), 0.1), Infinity);
  renderer.render(hub.scene, hub.camera);
});

if (import.meta.env.DEV) Object.assign(window, { __hub: hub });
