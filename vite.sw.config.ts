// Second build: compiles src/sw/worker.ts to dist/sw.js with the precache list of the first build.
import { defineConfig } from 'vite';
import { computeManifest, listDist } from './scripts/precache-manifest.mjs';

const manifest = computeManifest(listDist('dist'));

export default defineConfig({
  publicDir: false,
  define: { __PRECACHE__: JSON.stringify(manifest) },
  build: {
    outDir: 'dist',
    emptyOutDir: false,
    copyPublicDir: false,
    sourcemap: false,
    lib: { entry: 'src/sw/worker.ts', formats: ['iife'], name: 'btSw', fileName: () => 'sw.js' },
  },
});
