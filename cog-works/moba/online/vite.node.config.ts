// Bundles the match server and the load test for Node. Output stays out of the repository.
import path from 'node:path';
import { defineConfig } from 'vite';

const src = path.resolve(__dirname, '../src/online');

export default defineConfig({
  publicDir: false,
  logLevel: 'warn',
  build: {
    ssr: true,
    target: 'node22',
    outDir: path.resolve(__dirname, '../../node_modules/.cache/online'),
    emptyOutDir: true,
    rollupOptions: {
      input: { server: `${src}/server/main.ts`, bench: `${src}/bench/main.ts` },
      output: { entryFileNames: '[name].mjs', chunkFileNames: '[name].mjs' },
    },
  },
});
