// The test build (#193, ADR 0062): the release build of the same source, plus the marks of trial/marks.ts.
import { defineConfig, mergeConfig } from 'vite';
import { trialMarks } from './trial/marks.ts';
import releaseConfig from './vite.config.ts';

export function trialConfig(outDir: string) {
  return mergeConfig(releaseConfig, { build: { outDir, emptyOutDir: true }, plugins: [trialMarks()] });
}

export default defineConfig(() => trialConfig('dist-trial'));
