// The old copy (#275): the release build of the same source, plus the line of old/marks.ts. This is what Pages gets.
import { defineConfig, mergeConfig } from 'vite';
import { oldMarks } from './old/marks.ts';
import releaseConfig from './vite.config.ts';

export default defineConfig(() =>
  mergeConfig(releaseConfig, { build: { outDir: 'dist-old', emptyOutDir: true }, plugins: [oldMarks()] }),
);
