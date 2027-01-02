# The hub world

Where dead players go. Die or fall into the void in the arena (`/game/`) or on the MOBA map (`/moba/`) and you drop into
Keauhou Shopping Center in Kailua-Kona, Hawaiʻi, to run, climb and drive until your respawn timer ends. Then you are back
in the match.

![Dropping into the parking lot](docs/hub.webp)

![The whole place from the south-west](docs/keauhou.webp)

![An arena player and a MOBA player seeing each other](docs/two-games.webp)

From `cog-works/`:

```bash
npm run dev              # /hub-world/, /game/ and /moba/
npm run test:hub
npm run typecheck:hub
```

**Quickest look:** open `/hub-world/`, where no clock runs. The home page opens it from the cog with the island: the shop
starts in the card shop (`?at=shop`), the road in the parking lot, and the barrel on a wave (`?at=barrel`). From a match:
open `/moba/` and press *Test a defeat*, or click a purple pit. **See both games meet:** keep `/game/`
and `/moba/` open in two windows of the same browser, side by side, and die in both.

| Key | Does |
|---|---|
| W A S D | Run, or drive |
| Space | Jump, twice |
| Mouse (after a click) or arrow keys | Look |
| E | Get in or out of a car, look at a card in the shop |
| Enter | Go back early, arena only |

Touch devices get a stick and buttons. The turquoise pads throw you onto a shop's roof. Running off the edge of the map
drops you into the sea, and then you land in the parking lot again.

## How it fits together

| File | What |
|---|---|
| `src/HubWorld.ts` | The one class a game uses |
| `src/layout.ts` | The place as plain data: shops, streets, slope, cars, ramps |
| `src/keauhou.json` | The map data, written by `tools/build-map.py` |
| `src/shop.ts`, `shopView.ts`, `cards.ts` | The card shop's room, and how cards are painted |
| `src/main.ts` | The page `/hub-world/` |
| `src/physics.ts` | Running and driving, without graphics |
| `src/link.ts` | Who else is here |
| `src/placeView.ts`, `Avatar.ts`, `Hud.ts` | What you see |

The game owns the timer and decides who is dead. It calls `enter`, `update(dt, secondsLeft)` every frame, and `leave`, and
draws the hub's `scene` and `camera` while `active`. Nothing in the hub can change a match.

**Seeing others works only between windows of one browser on one computer.** `link.ts` sends positions over a
`BroadcastChannel`. For play over the internet, pass `HubLink` a `Wire` that goes through the game server. Cars are not
shared fairly yet: two players who press E at the same moment can both get the same car.

## The card shop

![The card shop](docs/card-shop.webp)

The glowing door in the shops opposite the parking lot leads into a room with every card of `public/data/cardData.json` on its
walls. Look at one from nearby and press E to read it. Nothing is sold in the room: the button below a card opens the site's
swap market. The room has places for 105 cards; later ones would not be shown. A new card of the day turns on the stand.

## The End of the World and its whirlpool

![Above the whirlpool](docs/end-of-the-world.webp)

A red path leads from the big parking lot along Aliʻi Drive to a lava cliff. Whoever falls into the whirlpool below is
swallowed, and [the bodyboarding game](../bodyboard/README.md) starts. It is drawn in place of the hub until the respawn timer
ends. Q or *Back to the hub* ends it early, on top of the cliff again.

**This cliff is invented, and so is its place.** The real one is 2.6 km south of the center, more than 3 km by road, which
is minutes away at the speeds here. It also lies beside the [graves of the battle of Kuamoʻo](https://en.wikipedia.org/wiki/Kuamoo_Burials)
of 1819, where more than 300 people died. OpenStreetMap marks the burial ground right next to the viewpoint, and
[a visitor guide](https://hawaiiguidehub.com/end-of-the-world-hawaii/) says graves lie along the walk and near the cliff edge.
So the game shows neither that land nor anything that looks like a grave. Please keep it that way when you extend the map.
Only the height is taken from the real cliff: 11 m, for the 30 to 40 feet that the guide gives.

**Time:** about 25 s on foot from the parking lot, 9 to 12 s by car, and 1 s more for the drop in. A MOBA visit lasts 10 s at
first and an arena visit 12 s, so short visits end before the whirlpool.

## The map: what is real

540 by 540 m around the center, at real size. North is -z, and y is meters above the sea.

| Real, from open data | Guessed |
|---|---|
| Outlines and places of 65 buildings | Height of most of them, and every wall, color and window |
| Streets, parking aisles and paths | How wide they are; parking stripes |
| Slope of the land, 13 to 78 m above the sea | Level ground under each building, and one level for the small shops |
| Areas: parking, golf course, lawns, pool | Nearly all palms; the cars, ramps, pads and signs |

The other cliffs around the edge are only where the map ends. The real coast is further west. Shop names and logos are left out,
because they belong to the shops.

**Sources.** Google Maps was the first idea, but [its terms](https://www.google.com/intl/en-gb/help/terms_maps/) forbid
copying its content or building other map data from it. This uses:

- [OpenStreetMap](https://www.openstreetmap.org/copyright) and Microsoft building outlines, through
  [Overture Maps](https://docs.overturemaps.org/attribution/), release 2026-12-16.0
- [AWS Terrain Tiles](https://github.com/tilezen/joerd/blob/master/docs/attribution.md) for the slope. Land heights courtesy
  of the U.S. Geological Survey.

**Licence.** `src/keauhou.json` is under the [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/), not the
project's GPL. Two duties follow: keep the credit that the hub shows at the bottom right, and share changes to that file under
the same licence. The code and art are not affected.

To fetch the data again, or for another place, change the coordinates at the top of `tools/build-map.py` and run it from
`hub-world/` (needs `pip install pyarrow shapely pillow`).

## Design guesses

Nobody has play-tested these.

- **A fall is a death.** In the arena it costs the round, for the rival too. It used to put you back at your spawn for free.
- **Wait:** 12 s in the arena after your own defeat (`FEEL.hubDuration`), still 3 s after the rival's. On the MOBA map
  10 s, a second more per minute of the match, 40 s at most (`moba/src/respawn.ts`).
- **Going back early** is allowed in the arena, where only the computer waits, and not in the MOBA, where the wait is the
  penalty.
- **The last defeat of a match** does not lead to the hub, because there is no respawn.
- **Eight cars, four ramps, no fighting.**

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
