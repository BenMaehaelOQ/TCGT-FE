// npm run online:bench: runs each load test against a fresh match server and prints a table.
// Each measures for 10 seconds; SECONDS changes that. Results are also saved as JSON next to the built server.
import { execFile, fork } from 'node:child_process';
import fs from 'node:fs';
import { cpus } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { build } from 'vite';

const here = import.meta.dirname;
const out = path.join(here, '../../node_modules/.cache/online');
const PORT = '8799';
const run = promisify(execFile);

const tests = [
  { name: '1 match, no added delay' },
  { name: '1 match, 60 ms round trip', LAG: 60, JITTER: 5 },
  { name: '1 match, 120 ms round trip', LAG: 120, JITTER: 20 },
  { name: '1 match, 60 ms, 15 updates/s', LAG: 60, JITTER: 5, SNAPSHOT_EVERY: 2 },
  { name: '1 match, 60 ms, 40 creatures', LAG: 60, JITTER: 5, CREATURES: 20 },
  { name: '10 matches', MATCHES: 10 },
  { name: '10 matches, 40 creatures each', MATCHES: 10, CREATURES: 20 },
  { name: '20 matches', MATCHES: 20 },
];

await build({ configFile: path.join(here, 'vite.node.config.ts') });
console.log(`${cpus().length} cores, ${cpus()[0]?.model}, Node ${process.version}`);

const results = [];
for (const { name, ...settings } of tests) {
  const env = { ...process.env, PORT, URL: `ws://127.0.0.1:${PORT}` };
  for (const [k, v] of Object.entries(settings)) env[k] = String(v);
  const server = fork(path.join(out, 'server.mjs'), { env, silent: true });
  await new Promise((ready, fail) => {
    server.stdout.once('data', ready);
    server.once('exit', () => fail(new Error('The match server did not start')));
  });
  const { stdout } = await run('node', [path.join(out, 'bench.mjs')], { env });
  server.removeAllListeners('exit');
  server.kill();
  const r = JSON.parse(stdout);
  results.push({ name, ...r });
  console.log(`done: ${name}`);
}

fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify(results, null, 2));
console.table(
  Object.fromEntries(
    results.map((r) => [
      r.name,
      {
        'own action ms p50': r.ackMs.p50,
        'own action ms p95': r.ackMs.p95,
        'seen by others ms p50': r.otherCastMs.p50,
        'seen by others ms p95': r.otherCastMs.p95,
        'correction m p99': r.correctionM.p99,
        'stutter %': +(r.starvedShare * 100).toFixed(2),
        'down kbit/s': Math.round(r.downKbitPerPlayer),
        'step ms p99': +r.server.stepMs.p99.toFixed(2),
        'server cores': +r.server.cpuCores.toFixed(3),
        'late steps': r.server.lateSteps,
      },
    ])
  )
);
