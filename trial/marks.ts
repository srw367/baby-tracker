// What makes the test build different from the release (#193, ADR 0062). Used only by vite.trial.config.ts.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { Plugin } from 'vite';
// @ts-expect-error untyped .mjs script
import { drawIcon, encodePng, ICONS } from '../scripts/make-icons.mjs';

const NAME = 'Baby TEST';
const LINE = 'TEST · made-up data only';
const BG = [0x8e, 0x24, 0xaa];
const MOON = [0xff, 0xe0, 0x4d];
const hex = (rgb: number[]) => '#' + rgb.map((c) => c.toString(16).padStart(2, '0')).join('');

/** Replaces the one occurrence of `find`; a source that has moved on fails the build rather than losing a mark. */
function once(text: string, find: string, put: string): string {
  const parts = text.split(find);
  if (parts.length !== 2) throw new Error(`test build: expected one "${find}", found ${parts.length - 1}`);
  return parts.join(put);
}

export function trialMarks(): Plugin {
  const css = readFileSync(resolve('trial/trial.css'), 'utf8').replace(/\r\n/g, '\n');
  const cssFile = `assets/trial-${createHash('sha256').update(css).digest('hex').slice(0, 8)}.css`;
  let outDir = '';
  let base = '/';
  let named = false; // the backup file name was marked
  let written = false; // the bundle is on disk

  return {
    name: 'bt-trial-marks',
    apply: 'build',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
      base = config.base;
    },
    transform(code, id) {
      if (!id.replaceAll('\\', '/').endsWith('/src/io/file-names.ts')) return null;
      named = true;
      return { code: once(code, '`baby-tracker-${', '`TEST-baby-tracker-${'), map: null };
    },
    generateBundle() {
      if (!named) this.error('test build: src/io/file-names.ts was not built, so backups would not be marked');
      this.emitFile({ type: 'asset', fileName: cssFile, source: css });
    },
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        let out = once(html, '<title>Baby Tracker</title>', `<title>${NAME}</title>`);
        out = once(out, 'name="apple-mobile-web-app-title" content="Baby"', `name="apple-mobile-web-app-title" content="${NAME}"`);
        out = once(out, '<h1 class="skeleton-title">Baby Tracker</h1>', `<h1 class="skeleton-title">${NAME}</h1>`);
        out = once(out, '<div id="app"', `<div class="trial-line">${LINE}</div>\n    <div id="app"`);
        return once(out, '</head>', `  <link rel="stylesheet" href="${base}${cssFile}">\n  </head>`);
      },
    },
    writeBundle() {
      written = true;
    },
    // After Vite has copied public/: the manifest and the icons are written over.
    closeBundle() {
      if (!written) return; // a failed build also gets here: its own error is the one to show
      const manifest = join(outDir, 'manifest.webmanifest');
      const m = JSON.parse(readFileSync(manifest, 'utf8')) as Record<string, unknown>;
      writeFileSync(manifest, JSON.stringify({ ...m, id: './trial', name: NAME, short_name: NAME }, null, 2) + '\n');
      for (const [file, size, options] of ICONS as [string, number, object][]) {
        writeFileSync(join(outDir, 'icons', file), encodePng(size, drawIcon(size, { ...options, bg: BG, moon: MOON })));
      }
      const svg = join(outDir, 'icons', 'icon.svg');
      writeFileSync(svg, once(once(readFileSync(svg, 'utf8'), '#1a1a1a', hex(BG)), '#d9a35f', hex(MOON)));
    },
  };
}
