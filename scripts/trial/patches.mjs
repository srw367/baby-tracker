// The only differences between the real app and a TEST build, as text edits on a staged copy of the source.
// Each edit must match exactly once, so a change in the app stops the build instead of leaving a real name behind.

export const TEST_DB_NAME = 'baby-tracker-TEST';
export const TEST_BASE = '/baby-tracker-test/';
export const TEST_APP_NAME = 'TEST Baby';

/** [file, find, replace] for every TEST build, old or new. */
export const COMMON = [
  // Its own database: never the real app's, even on the same host.
  ['src/db/open.ts', "opts.name ?? 'baby-tracker'", `opts.name ?? '${TEST_DB_NAME}'`],
  // Its own caches: a worker deletes the older caches with its prefix, and must not delete the real app's.
  ['src/sw/routing.ts', "CACHE_PREFIX = 'baby-tracker-shell-'", "CACHE_PREFIX = 'baby-tracker-test-shell-'"],
  // Its own path, so its service worker and home screen app are its own too.
  ['vite.config.ts', "base: '/baby-tracker/'", `base: '${TEST_BASE}'`],
  // Backups: the real app refuses a TEST file and the TEST app refuses a real one.
  ['src/io/envelope.ts', "EXPORT_FORMAT = 'baby-tracker-export'", "EXPORT_FORMAT = 'baby-tracker-TEST-export'"],
  ['src/io/file-names.ts', '`baby-tracker-${', '`TEST-baby-tracker-${'],
  // Name, label and mark.
  ['index.html', '<title>Baby Tracker</title>', `<title>${TEST_APP_NAME}</title>`],
  ['index.html', 'name="apple-mobile-web-app-title" content="Baby"', `name="apple-mobile-web-app-title" content="${TEST_APP_NAME}"`],
  ['index.html', '<h1 class="skeleton-title">Baby Tracker</h1>', `<h1 class="skeleton-title">${TEST_APP_NAME}</h1>`],
  ['index.html', '<div id="app" data-state="loading">', '<div class="bt-trial-mark">TEST · made-up data only</div>\n    <div id="app" data-state="loading">'],
  ['public/manifest.webmanifest', '"name": "Baby Tracker"', `"name": "${TEST_APP_NAME}"`],
  ['public/manifest.webmanifest', '"short_name": "Baby"', `"short_name": "${TEST_APP_NAME}"`],
  // The test tools and the timing of an update.
  ['src/main.ts', 'void boot(defaultBootEnv());', "startTrial(() => void boot(defaultBootEnv()));"],
  ['src/main.ts', "import { boot, defaultBootEnv } from './ui/boot';", "import { boot, defaultBootEnv } from './ui/boot';\nimport { startTrial } from './trial/trial';"],
  ['src/ui/boot.ts', 'onStep, onProgress: updating.progress,', 'onStep: trialStep(onStep), onProgress: trialProgress(updating.progress),'],
  ['src/ui/boot.ts', 'running = true;\n', 'running = true;\n    trialReady(() => app?.showStopped());\n'],
  ['src/ui/boot.ts', "import { openDb } from '../db/open';", "import { openDb } from '../db/open';\nimport { trialProgress, trialReady, trialStep } from '../trial/trial';"],
];

const STORES_END = "        deviceMeta: 'key',\n      })\n";
const V4 = `this.version(4)\n      .stores({\n        entries: 'id, start, [kind+start], running, dirty',\n        places: 'id, dirty',\n        sharedSettings: 'key, dirty',\n${STORES_END}      .upgrade(upgradeTo(4));`;
const WITH_INDEX = "'id, start, [kind+start], running, dirty, updatedAt'";

/** The NEW build adds an index, so that the time to build one is measured (design 7.4.6, N-07.25). */
export const NEW_ONLY = [['src/db/schema.ts', V4, V4.replace("'id, start, [kind+start], running, dirty'", WITH_INDEX)]];

/** One schema version above NEW, for N-07.73 (c). Applied after NEW_ONLY. */
export const NEWER_ONLY = [
  ['src/domain/schema-version.ts', 'SCHEMA_VERSION = 4;', 'SCHEMA_VERSION = 5;'],
  ['src/db/migrations/index.ts', '4: migrateV4 };', '4: migrateV4, 5: (record) => ({ ...record }) };'],
  [
    'src/db/schema.ts',
    '.upgrade(upgradeTo(4));',
    `.upgrade(upgradeTo(4));\n\n    this.version(5)\n      .stores({\n        entries: ${WITH_INDEX},\n        places: 'id, dirty',\n        sharedSettings: 'key, dirty',\n${STORES_END}      .upgrade(upgradeTo(5));`,
  ],
];

export function applyPatch(text, find, replace, file) {
  const parts = text.split(find);
  if (parts.length !== 2) throw new Error(`trial patch: expected one match in ${file}, found ${parts.length - 1}: ${find}`);
  return parts.join(replace);
}
