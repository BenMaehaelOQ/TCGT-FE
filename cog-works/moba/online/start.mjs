// npm run online: builds and starts the match server, and serves the test page.
import { fork } from 'node:child_process';
import path from 'node:path';
import { build, createServer } from 'vite';

const here = import.meta.dirname;
await build({ configFile: path.join(here, 'vite.node.config.ts') });
const server = fork(path.join(here, '../../node_modules/.cache/online/server.mjs'));
const web = await createServer({ root: path.join(here, '../..') });
await web.listen();

const stop = async () => {
  server.kill();
  await web.close();
  process.exit();
};
server.on('exit', stop);
process.on('SIGINT', stop);
process.on('SIGTERM', stop);

const base = web.resolvedUrls?.local[0] ?? 'http://localhost:5173/';
console.log(`\nOpen this page in two browser windows:\n  ${base}moba/online/\n`);
