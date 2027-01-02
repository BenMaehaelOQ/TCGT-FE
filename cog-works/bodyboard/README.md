# Bodyboarding

Ride an endless breaking wave at sunset: get speed off the bottom, fly off the lip, hide in the barrel and chain tricks
into combos. It uses the arena's fighters as riders. Everything else, the wave, tricks, board and name, is original.

From `cog-works/`:

```bash
npm run dev                 # then open /bodyboard/
npm run test:bodyboard
npm run typecheck:bodyboard
```

![In the barrel](docs/barrel.webp)

![Off the lip](docs/air.webp)

## How to play

| Keys (arrows work too) | On the wave | In the air |
|---|---|---|
| W, S | Up and down the face | Flip |
| A, D | Slow down, speed up | Spin |
| Space | Hold as you reach the lip to jump | Roll |
| E | Spin | Hold to hang upside down (invert) |
| Q | Back to the hub, when it was opened from there | |

On a touch screen there is a stick and two buttons. `?touch=1` shows them on a computer.

- **Speed** comes from riding down. More speed up the face and a longer hold on Space make a higher jump.
- **Finish every turn before you land.** Landing halfway through one is a fall.
- **The white water** chases you. Fall too far behind and it catches you.
- **Barrels** come every 12 seconds or so. Slow down to let the lip cover you; deeper pays more.
- **Combos:** each trick within 3 seconds of the last adds 1 to the multiplier. A repeated trick is worth half as much each
  time. A fall loses the open combo, never the banked score.
- **Stoke** fills with tricks. When it is full, everything counts double for 8 seconds.

## Opening it from another game

```ts
import { BodyboardGame } from '../../bodyboard/src';

const board = new BodyboardGame({ canvas, input }); // the game's own canvas and InputMap
board.enter({ fighter: 'pepe', onExit: ({ score, best }) => backToHub() });
// every frame while board.active
board.update(dt, secondsLeft); // Infinity for no limit
renderer.render(board.scene, board.camera);
// when the respawn timer ends
board.leave();
```

- The caller keeps the clock. A ride can end at any moment: `leave()` banks the tricks already landed, and removes the
  display and key listeners. It does not call `onExit`.
- Open combos are banked just before `secondsLeft` runs out.
- The wave starts under the rider at once, and the first barrel comes after about 4 seconds, so even a 10-second wait has
  something in it.
- Enter and Escape are left alone: the arena uses them to go back early and to pause.

## How it is built

`wave.ts`, `Ride.ts` and `score.ts` hold the rules and have no graphics. Places are measured from the curl, the point where
the wave is breaking, so the curl stays at 0 and the sea moves past it. The rules run in fixed steps of 1/120 s, so the frame
rate does not change a ride. `WaveView.ts` bends one mesh into the same shape the rules use.

## Guesses

Nobody has confirmed these. All are tuned by a scripted player, not by people:

- All speeds, jump heights, points and the 3-second combo window.
- A wave about 4 m high, breaking to the rider's right, and a barrel every 110 m.
- One minute per ride on its own page.
- A fall costs 1.3 seconds and the open combo, not the ride.
- Sunset, because the Kona coast looks west. The coast in the background is made up.

## Missing

- Sound.
- Other riders. Everybody has a wave of their own.
- The best score is kept in the browser only.
- It has not been tried on a real phone.
