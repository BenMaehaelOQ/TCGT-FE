/**
 * Load test: fills matches with ten automatic players over real sockets and reports
 * delay and server load as JSON. The players use the browser's own NetClient.
 *
 * URL (ws://127.0.0.1:8787), MATCHES (1), SECONDS (10), LAG round trip ms (0), JITTER ms (0)
 */
import { performance } from 'node:perf_hooks';
import { WebSocket } from 'ws';
import { NetClient, type PlayerInput, type Socket } from '../client/NetClient';
import { MAX_PLAYERS } from '../protocol';

const url = process.env.URL ?? 'ws://127.0.0.1:8787';
const matches = Number(process.env.MATCHES ?? 1);
const seconds = Number(process.env.SECONDS ?? 10);
const lag = Number(process.env.LAG ?? 0);
const jitter = Number(process.env.JITTER ?? 0);

/** When each throw was made, so that another player can time when they learn of it. */
const thrown = new Map<string, number>();
const ownCastMs: number[] = [];
const otherCastMs: number[] = [];
const timers: NodeJS.Timeout[] = [];
let measuring = false;
let hits = 0;
let casts = 0;
let downs = 0;

function bot(match: string, n: number): NetClient {
  let t = Math.random() * 100;
  let chargeLeft = 0;
  let seq = 0;
  const client: NetClient = new NetClient({
    socket: new WebSocket(`${url}/?match=${match}`) as unknown as Socket,
    lagMs: lag / 2,
    jitterMs: jitter,
    input(): PlayerInput {
      seq++;
      t += 1 / 30;
      const before = chargeLeft;
      if (chargeLeft > 0) chargeLeft--;
      else if (Math.random() < 0.05) chargeLeft = 5 + Math.floor(Math.random() * 30);
      if (before > 0 && chargeLeft === 0 && client.welcome) {
        thrown.set(`${match}/${client.welcome.id}/${seq}`, performance.now());
      }
      const units = lastView.units;
      const self = units.find((u) => u.id === client.welcome?.id);
      const foes = units.filter((u) => u.team !== client.team && u.hp > 0);
      const foe = foes[n % Math.max(1, foes.length)];
      // Stay near the middle so that the teams keep fighting.
      const pull = self && Math.hypot(self.x, self.z) > 14 ? 1 : 0;
      return {
        wishX: Math.sin(t * 0.9 + n) - (pull * (self?.x ?? 0)) / 10,
        wishZ: Math.cos(t * 0.7 + n * 2) - (pull * (self?.z ?? 0)) / 10,
        dodge: Math.random() < 0.01,
        charge: chargeLeft > 0,
        aimX: foe?.x ?? 0,
        aimZ: foe?.z ?? 0,
      };
    },
    onEvent(e, at) {
      if (!measuring) return;
      const first = n === 0;
      if (e.e === 'boom' && first && e.hit !== null) hits++;
      if (e.e === 'down' && first) downs++;
      if (e.e !== 'cast') return;
      if (first) casts++;
      const sent = thrown.get(`${match}/${e.by}/${e.seq}`);
      if (sent === undefined) return;
      (e.by === client.welcome?.id ? ownCastMs : otherCastMs).push(at - sent);
    },
  });
  let lastView = client.view();
  const timer = setInterval(() => {
    client.advance();
    lastView = client.view();
  }, 1000 / 60);
  timers.push(timer);
  return client;
}

function spread(list: number[]) {
  const s = [...list].sort((a, b) => a - b);
  const at = (p: number) => round(s[Math.min(s.length - 1, Math.floor(s.length * p))] ?? 0);
  return { n: s.length, p50: at(0.5), p95: at(0.95), p99: at(0.99), max: round(s.at(-1) ?? 0) };
}
const round = (n: number) => Math.round(n * 1000) / 1000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const bots: NetClient[] = [];
for (let m = 0; m < matches; m++) {
  for (let n = 0; n < MAX_PLAYERS; n++) bots.push(bot(`bench-${m}`, n));
  await sleep(20);
}
await sleep(2000);
const ready = bots.filter((b) => b.status === 'playing').length;
if (ready !== bots.length) {
  console.error(`Only ${ready} of ${bots.length} players connected`);
  process.exit(1);
}

const statsUrl = url.replace('ws', 'http') + '/stats';
for (const b of bots) {
  Object.assign(b.measures, { views: 0, starved: 0, bytesIn: 0, snapshots: 0 });
  b.measures.ackMs.length = b.measures.correctionM.length = 0;
}
await fetch(`${statsUrl}?reset=1`);
const cpu = process.cpuUsage();
measuring = true;
await sleep(seconds * 1000);
measuring = false;
const server = (await (await fetch(statsUrl)).json()) as Record<string, number>;
const used = process.cpuUsage(cpu);
const stillOn = bots.filter((b) => b.status === 'playing').length;
timers.forEach(clearInterval);
for (const b of bots) b.close();

const all = (pick: (b: NetClient) => number[]) => bots.flatMap(pick);
const sum = (pick: (b: NetClient) => number) => bots.reduce((n, b) => n + pick(b), 0);
console.log(
  JSON.stringify({
    players: bots.length,
    stillConnected: stillOn,
    addedRoundTripMs: lag,
    jitterMs: jitter,
    ackMs: spread(all((b) => b.measures.ackMs)),
    ownCastMs: spread(ownCastMs),
    otherCastMs: spread(otherCastMs),
    correctionM: spread(all((b) => b.measures.correctionM)),
    starvedShare: round(sum((b) => b.measures.starved) / sum((b) => b.measures.views)),
    downKbitPerPlayer: round((sum((b) => b.measures.bytesIn) * 8) / 1000 / seconds / bots.length),
    upKbitPerPlayer: round((server.bytesIn! * 8) / 1000 / seconds / bots.length),
    firstMatch: { casts, hits, downs },
    botCpuCores: round((used.user + used.system) / 1e6 / seconds),
    server,
  })
);
process.exit(0);
