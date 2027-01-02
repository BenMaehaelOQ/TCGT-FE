/**
 * Match server for local tests. Settings come from the environment:
 * PORT (8787), HOST (127.0.0.1), SNAPSHOT_EVERY (1 step),
 * CREATURES (0 zombies per team, to load-test waves).
 *
 * ws://host:port/?match=name joins a match, making it if needed. GET /stats reports load.
 */
import { createServer } from 'node:http';
import { monitorEventLoopDelay, performance } from 'node:perf_hooks';
import { WebSocketServer } from 'ws';
import { STEP_SECONDS } from '../../combat';
import { MAX_CLIENT_MESSAGE } from '../protocol';
import { Room } from './Room';

const PORT = Number(process.env.PORT ?? 8787);
const HOST = process.env.HOST ?? '127.0.0.1';
const SNAPSHOT_EVERY = Math.max(1, Number(process.env.SNAPSHOT_EVERY ?? 1));
const CREATURES = Math.max(0, Number(process.env.CREATURES ?? 0));
const STEP_MS = STEP_SECONDS * 1000;
const MAX_ROOMS = 200;

const rooms = new Map<string, Room>();

const loop = monitorEventLoopDelay({ resolution: 5 });
loop.enable();
let stats = freshStats();

function freshStats() {
  loop.reset();
  return {
    since: performance.now(),
    cpu: process.cpuUsage(),
    steps: [] as number[],
    late: 0,
    messagesOut: 0,
    bytesOut: 0,
    messagesIn: 0,
    bytesIn: 0,
  };
}

function percentile(sorted: number[], p: number): number {
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] ?? 0;
}

function report() {
  const seconds = (performance.now() - stats.since) / 1000;
  const cpu = process.cpuUsage(stats.cpu);
  const sorted = [...stats.steps].sort((a, b) => a - b);
  return {
    seconds,
    rooms: rooms.size,
    /** Milliseconds to step every match and send its snapshots; the budget is 33.3. */
    stepMs: {
      p50: percentile(sorted, 0.5),
      p95: percentile(sorted, 0.95),
      p99: percentile(sorted, 0.99),
      max: sorted.at(-1) ?? 0,
    },
    lateSteps: stats.late,
    /** 1 is one full processor core. */
    cpuCores: (cpu.user + cpu.system) / 1e6 / seconds,
    eventLoopDelayP99Ms: loop.percentile(99) / 1e6,
    memoryMb: process.memoryUsage().rss / 1024 / 1024,
    messagesOut: stats.messagesOut,
    bytesOut: stats.bytesOut,
    messagesIn: stats.messagesIn,
    bytesIn: stats.bytesIn,
  };
}

const http = createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  if (url.pathname !== '/stats') {
    res.writeHead(404).end();
    return;
  }
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(report()));
  if (url.searchParams.has('reset')) stats = freshStats();
});

/** Browsers send Origin: accept only pages served from the same machine name as the server. */
function originAllowed(origin: string | undefined, host: string | undefined): boolean {
  if (!origin) return true;
  try {
    const page = new URL(origin).hostname;
    const local = ['localhost', '127.0.0.1', '[::1]'];
    return page === new URL(`http://${host}`).hostname || local.includes(page);
  } catch {
    return false;
  }
}

const wss = new WebSocketServer({
  server: http,
  maxPayload: MAX_CLIENT_MESSAGE,
  perMessageDeflate: false,
  verifyClient: ({ origin, req }: { origin?: string; req: { headers: { host?: string } } }) =>
    originAllowed(origin, req.headers.host),
});

wss.on('connection', (ws, req) => {
  const asked = new URL(req.url ?? '/', 'http://localhost').searchParams.get('match');
  const name = /^[\w-]{1,32}$/.test(asked ?? '') ? asked! : 'test';
  let room = rooms.get(name);
  if (!room) {
    if (rooms.size >= MAX_ROOMS) {
      ws.close(1013, 'Server is full');
      return;
    }
    room = new Room(name, SNAPSHOT_EVERY, Math.floor(Math.random() * 2 ** 31), CREATURES);
    rooms.set(name, room);
  }
  const joined = room;
  ws.on('error', () => ws.terminate());
  const id = joined.join({
    send(text) {
      stats.messagesOut++;
      stats.bytesOut += Buffer.byteLength(text);
      ws.send(text);
    },
    pending: () => ws.bufferedAmount,
  });
  if (id === null) {
    ws.close(1013, 'Match is full');
    return;
  }
  ws.on('message', (data) => {
    const text = data.toString();
    stats.messagesIn++;
    stats.bytesIn += text.length;
    joined.receive(id, text);
  });
  ws.on('close', () => {
    joined.leave(id);
    if (joined.empty) rooms.delete(name);
  });
});

let due = performance.now() + STEP_MS;
function tick(): void {
  const now = performance.now();
  if (now - due > STEP_MS) stats.late++;
  // After a long stall, drop the time instead of racing through a backlog.
  if (now - due > STEP_MS * 5) due = now;
  while (due <= now) {
    const start = performance.now();
    for (const room of rooms.values()) room.step();
    stats.steps.push(performance.now() - start);
    // Two hours of steps is plenty for a report, and keeps memory bounded.
    if (stats.steps.length > 216_000) stats = freshStats();
    due += STEP_MS;
  }
  setTimeout(tick, Math.max(0, due - performance.now()));
}
setTimeout(tick, STEP_MS);

http.listen(PORT, HOST, () => {
  console.log(`Match server ready at ws://${HOST}:${PORT}`);
});
