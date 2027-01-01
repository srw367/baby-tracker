// Precache list and version for the service worker (ADR 0013, N-04).
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');

function included(path) {
  if (path === 'sw.js') return false;
  if (path.endsWith('.map')) return false;
  if (path.split('/').some((seg) => seg.startsWith('.'))) return false;
  return (
    path === 'index.html' ||
    path === 'manifest.webmanifest' ||
    path.startsWith('assets/') ||
    path.startsWith('icons/')
  );
}

/** files: Array<{ path, bytes }>, path relative to dist/ with '/' separators. */
export function computeManifest(files) {
  const kept = files.filter((f) => included(f.path)).sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  const hashes = kept.map((f) => sha(f.bytes)); // the worker puts back a missing file only if it matches (#325)
  const lines = kept.map((f, i) => `${f.path}\t${hashes[i]}`);
  const version = createHash('sha256').update(lines.join('\n')).digest('hex').slice(0, 16);
  return { version, urls: kept.map((f) => f.path), hashes };
}

export function listDist(dir) {
  const out = [];
  const walk = (d, prefix) => {
    for (const name of readdirSync(d)) {
      const p = join(d, name);
      const rel = prefix ? `${prefix}/${name}` : name;
      if (statSync(p).isDirectory()) walk(p, rel);
      else out.push({ path: rel, bytes: readFileSync(p) });
    }
  };
  walk(dir, '');
  return out;
}
