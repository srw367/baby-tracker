import { defineConfig } from 'vite';
import type { Plugin } from 'vite';

// ADR 0018: the strict policy goes into the production index.html only
// (the dev server injects inline styles that it would block).
const CSP =
  "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'none'; " +
  "connect-src 'self'; manifest-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'";

const cspMeta = (): Plugin => ({
  name: 'bt-csp-meta',
  apply: 'build',
  transformIndexHtml: {
    order: 'post',
    handler: (html) => html.replace(/<meta charset[^>]*>/i, (m) => `${m}\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`),
  },
});

export default defineConfig({
  base: '/baby-tracker/',
  plugins: [cspMeta()],
  define: { __APP_VERSION__: JSON.stringify(process.env.npm_package_version ?? '0.0.0') },
  build: { assetsInlineLimit: 0, sourcemap: false, modulePreload: { polyfill: false } },
});
