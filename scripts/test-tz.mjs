// Runs the unit suite under a chosen HOST time zone (design 3.1 rule 9, D-10.5).
// Usage: npm run test:tz -- Asia/Kolkata      (or: node scripts/test-tz.mjs Asia/Kolkata [vitest args])
// Windows Git Bash ignores `TZ=... npm test`, so the zone is set here, in this
// process, before vitest is started. Node reads TZ from process.env at start-up
// of the child, so the child inherits it.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const [zone, ...vitestArgs] = process.argv.slice(2);
if (!zone) {
  console.error('Usage: node scripts/test-tz.mjs <IANA zone, e.g. Asia/Kolkata> [vitest args]');
  process.exit(2);
}
try {
  new Intl.DateTimeFormat('en-US', { timeZone: zone });
} catch {
  console.error(`Not a valid IANA time zone: ${zone}`);
  process.exit(2);
}

process.env.TZ = zone;
const hostZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
console.log(`[test-tz] host TZ = ${zone} (this process resolves it as ${hostZone})`);

const vitestEntry = fileURLToPath(new URL('../node_modules/vitest/vitest.mjs', import.meta.url));
const result = spawnSync(process.execPath, [vitestEntry, 'run', ...vitestArgs], {
  stdio: 'inherit',
  env: process.env,
});
process.exit(result.status ?? 1);
