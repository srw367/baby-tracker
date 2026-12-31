// P-09: fail if built output references any external URL.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

// Allowed after "scheme://": exact SVG/XLink namespace strings, localhost, 127.0.0.1 (optional port).
const ALLOWED_AFTER_SCHEME =
  /^(?:www\.w3\.org\/2000\/svg|www\.w3\.org\/1999\/xlink|localhost(?::\d+)?(?:\/[^\s"'`<>)]*)?|127\.0\.0\.1(?::\d+)?(?:\/[^\s"'`<>)]*)?)$/i;

// Decision 50: exact-match allow-list of documentation links inside library code.
const ALLOWLIST_FILE = join(dirname(fileURLToPath(import.meta.url)), 'bundle-allowlist.json');
const defaultAllowlist = () => JSON.parse(readFileSync(ALLOWLIST_FILE, 'utf8'));
// N-04.13: gzip budget for the precached JS + CSS (decision 55; raised by 267, 370, 391, then by 437).
export const BUDGET_BYTES = 200_000;
// The home build (`--home`): the same app with sync (PO decisions 395 and 411). It alone may fetch from the page.
export const HOME_BUDGET_BYTES = 200_000;
const FETCH_CALL = /\bfetch\s*\(/;

export function findExternalUrls(text, allowlist = defaultAllowlist()) {
  const found = [];
  const allowed = new Set(allowlist.map((e) => e.url));
  // Any http/https/ws/wss scheme followed by // is suspect, even if the host is split,
  // concatenated or interpolated; only the exact allow-listed forms pass.
  const schemeRe = /\b(?:https?|wss?):\/\/[^\s"'`<>)]*/gi;
  for (const m of text.matchAll(schemeRe)) {
    const rest = m[0].replace(/^[a-z]+:\/\//i, '');
    if (!ALLOWED_AFTER_SCHEME.test(rest) && !allowed.has(m[0])) found.push(m[0]);
  }
  // Protocol-relative //host (domain or IPv4).
  const bareRe = /\/\/((?:[a-z0-9][a-z0-9-]*\.)+[a-z]{2,}|\d{1,3}(?:\.\d{1,3}){3})(?::\d+)?[^\s"'`<>)]*/gi;
  for (const m of text.matchAll(bareRe)) {
    const start = m.index ?? 0;
    if (/[\w:/]/.test(text[start - 1] ?? '')) continue;
    if (m[1] === '127.0.0.1') continue;
    found.push(m[0]);
  }
  // A protocol-relative URL built from pieces: "//"+host, '//'+host, `//${host}`, "//cdn."+"example.com".
  for (const m of text.matchAll(/["'`]\/\/[\w.-]*(?:["'`]\s*\+|\$\{)/g)) found.push(m[0]);
  return found;
}

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* walk(p);
    else yield p;
  }
}

function main() {
  const args = process.argv.slice(2);
  const home = args.includes('--home');
  const budget = home ? HOME_BUDGET_BYTES : BUDGET_BYTES;
  const dir = resolve(args.find((a) => !a.startsWith('--')) ?? 'dist');
  let bad = 0;
  let gz = 0;
  for (const file of walk(dir)) {
    if (!/\.(html?|js|mjs|css|json|svg|webmanifest|map)$/i.test(file)) continue;
    const text = readFileSync(file, 'utf8');
    for (const url of findExternalUrls(text)) {
      console.error(`External URL in ${file}: ${url}`);
      bad++;
    }
    // P-09: only the top-level service worker (dist/sw.js) may call fetch; in the home build the page may too.
    if (!home && /\.m?js$/i.test(file) && relative(dir, file) !== 'sw.js' && FETCH_CALL.test(text)) {
      console.error(`fetch( in JS ${file}: only top-level dist/sw.js may call fetch (P-09)`);
      bad++;
    }
    // Precached JS + CSS only: not the worker itself, not source maps.
    if (/\.(js|mjs|css)$/i.test(file) && !/(^|[\\/])sw\.js$/.test(file)) gz += gzipSync(text).length;
  }
  console.log(`check-bundle: precached JS + CSS = ${(gz / 1000).toFixed(1)} kB gzip (budget ${budget / 1000} kB)`);
  if (gz > budget) {
    console.error(`Over the ${budget / 1000} kB gzip budget (N-04, decisions 55, 267, 370, 391, 395, 411, 437)`);
    bad++;
  }
  if (bad) process.exit(1);
  console.log(`check-bundle: no external URLs in ${dir}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
