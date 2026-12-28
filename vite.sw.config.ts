// Second build: compiles src/sw/worker.ts to dist/sw.js with the precache list of the first build.
import { defineConfig } from 'vite';
// @ts-expect-error untyped .mjs script
import { computeManifest, listDist } from './scripts/precache-manifest.mjs';

/** The worker build for the app build in `outDir` (the release's `dist`, or the test build's folder). */
export function swConfig(outDir: string) {
  const manifest = computeManifest(listDist(outDir));
  return defineConfig({
    publicDir: false,
    define: { __PRECACHE__: JSON.stringify(manifest) },
    build: {
      outDir,
      emptyOutDir: false,
      copyPublicDir: false,
      sourcemap: false,
      lib: { entry: 'src/sw/worker.ts', formats: ['iife'], name: 'btSw', fileName: () => 'sw.js' },
    },
  });
}

export default defineConfig(() => swConfig('dist'));
