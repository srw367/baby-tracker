// The home build (sync-and-server.md section 1): the same commit as the Pages build, plus the sync code. The home server
// serves it. vite.config.ts, the Pages build, stays the default and has no sync code. The only difference is the entry
// script: src/home.ts instead of src/main.ts.
import { defineConfig, mergeConfig } from 'vite';
import type { Plugin, UserConfig } from 'vite';
import releaseConfig from './vite.config.ts';

const homeEntry = (): Plugin => ({
  name: 'bt-home-entry',
  transformIndexHtml: {
    order: 'pre',
    handler(html) {
      const parts = html.split('/src/main.ts');
      // Never a home build that silently has no sync.
      if (parts.length !== 2) throw new Error('index.html: expected one script of /src/main.ts');
      return parts.join('/src/home.ts');
    },
  },
});

export function homeConfig(outDir: string): UserConfig {
  return mergeConfig(releaseConfig, { build: { outDir, emptyOutDir: true }, plugins: [homeEntry()] });
}

export default defineConfig(() => homeConfig('dist-home'));
