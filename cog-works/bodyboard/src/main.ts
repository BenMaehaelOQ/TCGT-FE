/** Bodyboarding on its own page: pick a rider, one minute, see the score. */
import { createAppScene } from '../../game/src/app/scene';
import { InputMap } from '../../game/src/input/InputMap';
import { FIGHTER_ORDER, fighterLabel, loadFighterCatalog } from '../../game/src/model/fighterRegistry';
import { isTouchDevice } from '../../game/src/input/touchDevice';
import { BodyboardGame } from '.';

const SECONDS = 60;
const element = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const canvas = element<HTMLCanvasElement>('view');
const { renderer, timer } = createAppScene(canvas);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
renderer.setSize(window.innerWidth, window.innerHeight, false);

const input = new InputMap();
input.attach(window);
const game = new BodyboardGame({ canvas, input });
const menu = element('menu');
const result = element('result');
const go = element<HTMLButtonElement>('go');
let fighter = '';
let left = 0;
const number = (n: number) => n.toLocaleString('en-US');

function choose(slug: string): void {
  fighter = slug;
  for (const b of element('fighters').children) {
    b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.slug === slug));
  }
  game.prepare(slug);
}

function paddleOut(): void {
  menu.hidden = true;
  game.camera.clearViewOffset();
  go.blur();
  left = SECONDS;
  game.enter({ fighter });
}

/** Keep the rider in the part of the screen that the menu leaves free. */
function showBesideMenu(): void {
  const { clientWidth: w, clientHeight: h } = canvas;
  const free = w - menu.offsetWidth;
  game.camera.aspect = w / h;
  game.camera.setViewOffset(w, h, free > 200 ? -menu.offsetWidth / 2 : 0, 0, w, h);
}

function finish(): void {
  const before = Number(result.dataset.best ?? 0);
  game.leave();
  const { score, best } = game.result;
  const record = score > 0 && score === best && best > before;
  result.dataset.best = String(best);
  result.textContent = `${number(score)} points. ${record ? 'Your best yet!' : `Your best: ${number(best)}`}
Best combo: ${number(game.ride.score.bestCombo)}`;
  go.textContent = 'Go again';
  menu.hidden = false;
  // Not the button: a Space meant for a jump would start the next ride
  result.focus();
}

go.addEventListener('click', paddleOut);
if (isTouchDevice()) {
  const moves = element('moves').querySelectorAll('dd');
  moves[1]!.textContent = 'Hold Jump as you reach the lip';
  moves[2]!.textContent = 'Stick spins and flips, Jump rolls, Invert holds';
  moves[3]!.textContent = 'Hold left to slow down under the lip';
}

renderer.setAnimationLoop((time) => {
  timer.update(time);
  const dt = Math.min(timer.getDelta(), 0.1);
  if (game.active) {
    left -= dt;
    game.update(dt, left);
    if (left <= 0) finish();
  } else showBesideMenu();
  renderer.render(game.scene, game.camera);
});

if (import.meta.env.DEV) Object.assign(window, { __board: { game, input, renderer, setLeft: (s: number) => (left = s) } });

async function start(): Promise<void> {
  await loadFighterCatalog();
  for (const slug of FIGHTER_ORDER) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = fighterLabel(slug);
    button.dataset.slug = slug;
    button.addEventListener('click', () => choose(slug));
    element('fighters').append(button);
  }
  choose(FIGHTER_ORDER[0]!);
  // Something to look at behind the menu
  result.dataset.best = String(game.result.best);
  game.enter({ fighter });
  game.update(0, Infinity);
  game.leave();
}

void start();
