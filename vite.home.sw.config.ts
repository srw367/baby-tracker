// The service worker of the home build, as vite.sw.config.ts builds it for dist.
import { defineConfig } from 'vite';
import { swConfig } from './vite.sw.config.ts';

export default defineConfig(() => swConfig('dist-home'));
