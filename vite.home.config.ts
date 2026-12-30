// The home build (sync-and-server.md section 1): the same commit as the Pages build, plus the sync code. The home server
// serves it. vite.config.ts, the Pages build, stays the default and has no sync code. Two differences: the entry script is
// src/home.ts instead of src/main.ts, and the page may connect to its own origin (section 6).
import { defineConfig, mergeConfig } from 'vite';
import type { Plugin, UserConfig } from 'vite';
import releaseConfig from './vite.config.ts';

const homeEntry = (): Plugin => ({
  name: 'bt-home-entry',
  transformIndexHtml: {
    order: 'pre',
    handler(html) {
      const swap = (text: string, from: string, to: string) => {
        const parts = text.split(from);
        // Never a home build that silently has no sync, or can't send.
        if (parts.length !== 2) throw new Error(`index.html: expected ${from} once`);
        return parts.join(to);
      };
      return swap(swap(html, '/src/main.ts', '/src/home.ts'), "connect-src 'none'", "connect-src 'self'");
    },
  },
});

export function homeConfig(outDir: string): UserConfig {
  return mergeConfig(releaseConfig, { build: { outDir, emptyOutDir: true }, plugins: [homeEntry()] });
}

export default defineConfig(() => homeConfig('dist-home'));
