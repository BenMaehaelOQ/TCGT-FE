# The hub world

Where dead players go. Die or fall into the void in the arena (`/game/`) or on the MOBA map (`/moba/`) and you drop into
one open city to run, climb and drive until your respawn timer ends. Then you are back in the match.

![Dropping into the city](docs/hub.webp)

![An arena player and a MOBA player seeing each other](docs/two-games.webp)

From `cog-works/`:

```bash
npm run dev              # /game/ and /moba/
npm run test:hub
npm run typecheck:hub
```

**Quickest look:** open `/moba/` and press *Test a defeat*, or click a purple pit. **See both games meet:** keep `/game/`
and `/moba/` open in two windows of the same browser, side by side, and die in both.

| Key | Does |
|---|---|
| W A S D | Run, or drive |
| Space | Jump, twice |
| Mouse (after a click) or arrow keys | Look |
| E | Get in or out of a car |
| Enter | Go back early, arena only |

Touch devices get a stick and buttons. The turquoise pads throw you up, some of them onto a roof.

## How it fits together

| File | What |
|---|---|
| `src/HubWorld.ts` | The one class a game uses |
| `src/layout.ts` | The city as plain data |
| `src/physics.ts` | Running and driving, without graphics |
| `src/link.ts` | Who else is here |
| `src/cityView.ts`, `Avatar.ts`, `Hud.ts` | What you see |

The game owns the timer and decides who is dead. It calls `enter`, `update(dt, secondsLeft)` every frame, and `leave`, and
draws the hub's `scene` and `camera` while `active`. Nothing in the hub can change a match.

**Seeing others works only between windows of one browser on one computer.** `link.ts` sends positions over a
`BroadcastChannel`. For play over the internet, pass `HubLink` a `Wire` that goes through the game server. Cars are not
shared fairly yet: two players who press E at the same moment can both get the same car.

## Design guesses

Nobody has play-tested these.

- **A fall is a death.** In the arena it costs the round, for the rival too. It used to put you back at your spawn for free.
- **Wait:** 12 s in the arena after your own defeat (`FEEL.hubDuration`), still 3 s after the rival's. On the MOBA map
  10 s, a second more per minute of the match, 40 s at most (`moba/src/respawn.ts`).
- **Going back early** is allowed in the arena, where only the computer waits, and not in the MOBA, where the wait is the
  penalty.
- **The last defeat of a match** does not lead to the hub, because there is no respawn.
- **The city:** 5 by 5 blocks, 254 m across, eight cars, no fighting.

## Voice chat: not built

The idea is that the hub is the only place with voice. Three ways, checked 2027-01-02:

| Way | Cost | Catch |
|---|---|---|
| A button that opens a Discord voice channel | None | Opens Discord, so a visit of 10 to 40 s is mostly spent joining |
| [Cloudflare Realtime](https://developers.cloudflare.com/realtime/sfu/platform/pricing/) | First 1,000 GB a month free, then $0.05 per GB | More to build |
| [LiveKit Cloud](https://livekit.com/pricing.md) | 5,000 participant minutes a month free, then from $50 a month | Minutes run out: 5,000 is about 15,000 visits of 20 s |

At an assumed 32 kbit/s, one speaker heard by one listener is about 14 MB an hour. Ten people all talking at once is about
1.3 GB an hour, so the free 1,000 GB would last for some 770 hours of that.

Any of them needs the hub to work over the internet first. Voice between strangers also needs mute, block and report, a
microphone that starts off, and a decision on minimum age.
