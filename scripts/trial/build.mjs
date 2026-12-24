// Builds the TEST apps for the parents' trial of a storage upgrade (decision 318, issue #193). See README.md.
//   node scripts/trial/build.mjs [--old <git ref, default origin/main>]
// Output: .trial/site/{old,new,newer}. The real build, src/ and dist/ are not touched.
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findExternalUrls } from '../check-bundle.mjs';
import { listDist } from '../precache-manifest.mjs';
import { writeTestIcons } from './icons.mjs';
import { applyPatch, COMMON, NEW_ONLY, NEWER_ONLY, TEST_APP_NAME, TEST_DB_NAME } from './patches.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, '../..');
const work = join(repo, '.trial/work'); // inside the repo, so that node_modules is found
const site = join(repo, '.trial/site');
const PARTS = ['src', 'public', 'index.html', 'package.json', 'tsconfig.json', 'vite.config.ts', 'vite.sw.config.ts', 'scripts/precache-manifest.mjs'];

const git = (...args) => execFileSync('git', args, { cwd: repo, maxBuffer: 1 << 26 });
const arg = process.argv.indexOf('--old');
const oldRef = arg > 0 ? process.argv[arg + 1] : 'origin/main';

function stageFromGit(ref, dir) {
  const files = git('ls-tree', '-r', '--name-only', ref, '--', ...PARTS).toString().split('\n').filter(Boolean);
  for (const file of files) {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    writeFileSync(join(dir, file), git('show', `${ref}:${file}`));
  }
}

function stageFromTree(dir) {
  for (const part of PARTS) {
    if (!existsSync(join(repo, part))) continue;
    mkdirSync(dirname(join(dir, part)), { recursive: true });
    cpSync(join(repo, part), join(dir, part), { recursive: true });
  }
}

const schemaOf = (dir) => Number(/SCHEMA_VERSION = (\d+);/.exec(readFileSync(join(dir, 'src/domain/schema-version.ts'), 'utf8'))?.[1]);
const dependenciesOf = (dir) => JSON.stringify(JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')).dependencies);

function patch(dir, edits) {
  for (const [file, find, replace] of edits) {
    const path = join(dir, file);
    const text = readFileSync(path, 'utf8').replaceAll('\r\n', '\n');
    writeFileSync(path, applyPatch(text, find, replace, file));
  }
}

function build(name, label, stage, extra, schema) {
  const dir = join(work, name);
  stage(dir);
  if (dependenciesOf(dir) !== dependenciesOf(repo)) throw new Error(`${name}: dependencies differ from the installed ones`);
  patch(dir, [...COMMON, ...extra]);
  if (schemaOf(dir) !== schema) throw new Error(`${name}: expected schema version ${schema}, found ${schemaOf(dir)}`);
  cpSync(join(here, 'app'), join(dir, 'src/trial'), { recursive: true });
  writeFileSync(join(dir, 'src/trial/build-info.ts'), `export const BUILD = { name: '${label}', schema: ${schema} };\n`);
  writeTestIcons(join(dir, 'public/icons'));
  const env = { ...process.env, NODE_ENV: 'production', npm_package_version: JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')).version };
  const vite = join(repo, 'node_modules/vite/bin/vite.js');
  for (const config of ['vite.config.ts', 'vite.sw.config.ts']) {
    execFileSync(process.execPath, [vite, 'build', '-c', config], { cwd: dir, env, stdio: ['ignore', 'ignore', 'inherit'] });
  }
  check(name, join(dir, 'dist'));
  cpSync(join(dir, 'dist'), join(site, name), { recursive: true });
  console.log(`trial: ${name} built (schema version ${schema})`);
}

/** The finished files must carry the TEST names and none of the real ones, and no external address (P-09). */
function check(name, dist) {
  const text = new Map(listDist(dist).filter((f) => /\.(html|js|css|json|svg|webmanifest)$/.test(f.path)).map((f) => [f.path, f.bytes.toString('utf8')]));
  const all = [...text.values()].join('\n');
  const problems = [];
  if (!all.includes(TEST_DB_NAME)) problems.push('no TEST database name');
  if (/(["'`])baby-tracker\1/.test(all)) problems.push('the real database name');
  if (all.includes('baby-tracker-shell-')) problems.push("the real app's cache names");
  if (all.includes("'baby-tracker-export'") || all.includes('`baby-tracker-export`') || all.includes('"baby-tracker-export"')) problems.push('the real backup format');
  if (!text.get('manifest.webmanifest')?.includes(TEST_APP_NAME)) problems.push('no TEST app name');
  for (const [path, body] of text) for (const url of findExternalUrls(body)) problems.push(`external URL in ${path}: ${url}`);
  if (problems.length) throw new Error(`${name}: ${problems.join('; ')}`);
}

rmSync(join(repo, '.trial'), { recursive: true, force: true });
mkdirSync(site, { recursive: true });
build('old', 'OLD', (dir) => stageFromGit(oldRef, dir), [], 3);
build('new', 'NEW', stageFromTree, NEW_ONLY, 4);
build('newer', 'NEWER', stageFromTree, [...NEW_ONLY, ...NEWER_ONLY], 5);
cpSync(join(here, 'serve.mjs'), join(site, 'serve.mjs'));
writeFileSync(join(site, 'current.txt'), 'old\n');
const short = (ref) => git('rev-parse', '--short', ref).toString().trim();
console.log(`trial: old = ${oldRef} (${short(oldRef)}), new = working tree on ${short('HEAD')}. Serving starts with "old".`);
