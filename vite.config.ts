import { defineConfig } from 'vite';
import type { Plugin } from 'vite';

// ADR 0018: the strict policy lives in index.html. The dev server injects inline
// styles that it would block, so it is stripped when serving (build keeps it).
const cspMeta = (): Plugin => ({
  name: 'bt-csp-meta',
  apply: 'serve',
  transformIndexHtml: (html) => html.replace(/\s*<meta http-equiv="Content-Security-Policy"[^>]*>/i, ''),
});

export default defineConfig({
  base: '/baby-tracker/',
  plugins: [cspMeta()],
  define: { __APP_VERSION__: JSON.stringify(process.env.npm_package_version ?? '0.0.0') },
  build: { assetsInlineLimit: 0, sourcemap: false, modulePreload: { polyfill: false } },
});
