// The test build's service worker: the release worker, listing the files of dist-trial.
import { defineConfig } from 'vite';
import { swConfig } from './vite.sw.config.ts';

export default defineConfig(() => swConfig('dist-trial'));
