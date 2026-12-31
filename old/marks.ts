// What makes the old copy different from the release (#275): one line above the app and its stylesheet.
// Used only by vite.old.config.ts. Everything else, storage and file names included, stays the release's.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Plugin } from 'vite';
import { once } from '../trial/once.ts';

const LINE = 'Old copy · use the new app';

export function oldMarks(): Plugin {
  const css = readFileSync(resolve('old/old.css'), 'utf8').replace(/\r\n/g, '\n');
  const cssFile = `assets/old-${createHash('sha256').update(css).digest('hex').slice(0, 8)}.css`;
  let base = '/';

  return {
    name: 'bt-old-marks',
    apply: 'build',
    configResolved(config) {
      base = config.base;
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: cssFile, source: css });
    },
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        const out = once('old copy', html, '<div id="app"', `<div class="old-line">${LINE}</div>\n    <div id="app"`);
        return once('old copy', out, '</head>', `  <link rel="stylesheet" href="${base}${cssFile}">\n  </head>`);
      },
    },
  };
}
