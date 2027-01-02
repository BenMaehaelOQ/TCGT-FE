# Online test

Two to ten players share one match. The server owns the rules; browsers send what the player wants and draw what the
server says. Movement and Fireball only. From `cog-works/`:

```bash
npm run online           # match server and test page; open the printed address in two windows
npm run online:bench     # ten automatic players, delay and server load (under two minutes)
```

`?match=name` picks a match and `?lag=100` adds a pretend 100 ms round trip. The server listens only on your own machine
unless `HOST` is set.

| File | What |
|---|---|
| `protocol.ts` | The messages, and the check on everything a client sends |
| `fighterStep.ts` | One step of movement and charging. Server and browser run the same code |
| `OnlineMatch.ts` | One match: applies commands, flies Fireballs, and asks `../combat` who gets hurt |
| `server/` | Match rooms, WebSocket connections, the 30-per-second loop, `GET /stats` |
| `client/NetClient.ts` | Sends commands, predicts your own fighter, smooths the others. No graphics |
| `client/main.ts` | The test page |
| `bench/` | Ten automatic players, using the same `NetClient` |

## How it stays fair and smooth

- The server takes one command per step from each player. Late ones may catch up by at most 8 steps, a quarter second,
  so sending faster or holding commands back gains little.
- Your own fighter moves at once. Each server state then replaces it, and the commands still on their way are replayed.
- Other units are drawn 100 ms in the past, so that a late update doesn't make them jump.
- A Fireball appears when the server confirms it, one round trip after release.

## Measured on 2027-01-02

Node 22 on a 4-core 2.1 GHz cloud machine, server and players on the same machine, 10 seconds per row. The network delay is
pretended in the client, and the 60 ms rows add up to 5 ms of jitter each way. The server has 33.3 ms for each step.

| Ten players per match | Own action confirmed, median / 95% | Throw reaches others, median / 95% | Download per player | Slowest 1% of steps | Processor cores |
|---|---|---|---|---|---|
| 1 match, no added delay | 12 / 19 ms | 12 / 20 ms | 183 kbit/s | 1.0 ms | 0.07 |
| 1 match, 60 ms round trip | 75 / 83 ms | 75 / 83 ms | 186 kbit/s | 1.2 ms | 0.07 |
| 1 match, 120 ms + up to 20 ms jitter each way | 147 / 175 ms | 148 / 180 ms | 188 kbit/s | 0.9 ms | 0.08 |
| 1 match, 60 ms, 15 updates a second | 75 / 83 ms | 102 / 117 ms | 92 kbit/s | 0.7 ms | 0.07 |
| 1 match, 60 ms, 40 zombies fighting | 76 / 84 ms | 78 / 84 ms | 467 kbit/s | 1.0 ms | 0.08 |
| 10 matches | 18 / 32 ms | 18 / 31 ms | 180 kbit/s | 2.7 ms | 0.14 |
| 10 matches, 40 zombies each | 19 / 36 ms | 20 / 37 ms | 467 kbit/s | 3.7 ms | 0.16 |
| 20 matches | 21 / 38 ms | 21 / 38 ms | 184 kbit/s | 4.9 ms | 0.22 |

- Prediction was off by 1 to 10 cm in the worst 1% of updates, and by nothing in half of them. The single worst was 52 cm.
- Uploads are about 37 kbit/s per player. No step was late, and no player was dropped.
- With 1% and 3% of packets lost (separate 20-second runs at 60 ms), 95% of actions were confirmed within 96 and 114 ms,
  with single stalls up to 366 ms. Real stalls will be longer: the lost packets here were resent over a link with no delay
  of its own.
- Not measured: real internet connections, phones, walls and pathfinding, towers, more than one spell.

## Not here yet

Reconnecting to the same seat, accounts, matchmaking, encryption (`wss://`), fog of war (everyone is sent everything), the
three-lane map, and fire left on the ground. Fireballs use the arena's speed, size and damage, but a new arc that lands where
the pointer is; the arena's arc only suits its fixed 5.5 m aim.
