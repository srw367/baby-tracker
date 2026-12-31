// The old copy's service worker: the release worker, listing the files of dist-old.
import { defineConfig } from 'vite';
import { swConfig } from './vite.sw.config.ts';

export default defineConfig(() => swConfig('dist-old'));
