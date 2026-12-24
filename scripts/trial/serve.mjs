// Serves one TEST build at a time on 127.0.0.1, and switches between them as a deploy would. Node only; see README.md.
//   node serve.mjs [--port 4188] [--dir <site>]
//   node serve.mjs --switch old|new|newer [--dir <site>]      (while the server runs)
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const BASE = '/baby-tracker-test/';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };

const option = (name) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const here = dirname(fileURLToPath(import.meta.url));
// Copied into the site folder, it serves that folder; in the repository, the one build.mjs made.
const site = resolve(option('--dir') ?? (existsSync(join(here, 'old')) ? here : join(here, '../../.trial/site')));
const state = join(site, 'current.txt');
const current = () => readFileSync(state, 'utf8').trim();

const to = option('--switch');
if (to !== undefined) {
  if (!['old', 'new', 'newer'].includes(to) || !existsSync(join(site, to, 'index.html'))) {
    console.error(`No build "${to}" in ${site}. Use old, new or newer.`);
    process.exit(1);
  }
  writeFileSync(state, `${to}\n`);
  console.log(`Now serving: ${to}`);
} else {
  const port = Number(option('--port') ?? 4188);
  createServer((req, res) => {
    const send = (status, headers = {}, body) => {
      res.writeHead(status, { 'cache-control': 'no-store', ...headers });
      res.end(req.method === 'HEAD' ? undefined : body);
    };
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(405);
    let path;
    try {
      path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    } catch {
      return send(400);
    }
    if (path === '/' || path === BASE.slice(0, -1)) return send(302, { location: BASE });
    if (!path.startsWith(BASE)) return send(404);
    const root = join(site, current());
    const file = resolve(root, path.slice(BASE.length) || 'index.html');
    if (!file.startsWith(root + sep) || !existsSync(file) || !statSync(file).isFile()) return send(404);
    send(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }, readFileSync(file));
  }).listen(port, '127.0.0.1', () => console.log(`TEST app (${current()}) on http://127.0.0.1:${port}${BASE}  from ${site}`));
}
