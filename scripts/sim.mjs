// The sync tests with two phones and the real server (docs/design/sync-and-server.md section 13; tests/sim/).
// Usage: npm run sim                                  the sync cases and the simulation's fixed set of seeds
//        npm run sim:long -- [minutes] [processes]    new seeds for that long (default 15), in parallel (at most 4)
// Needs the server's Python: server/.venv, or BT_SERVER_PYTHON. BT_SIM_FROM picks the first seed of a long run.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const vitest = fileURLToPath(new URL('../node_modules/vitest/vitest.mjs', import.meta.url));
const args = process.argv.slice(2);

function run(files, env) {
  return new Promise((done) => {
    spawn(process.execPath, [vitest, 'run', ...files, '--disableConsoleIntercept'], { stdio: 'inherit', env: { ...process.env, ...env } })
      .on('close', (code) => done(code ?? 1));
  });
}

if (args[0] !== '--long') {
  process.exit(await run(['tests/unit/sync/'], {}));
}

const [minutes = 15, processes = 4] = args.slice(1).map(Number);
if (!(minutes > 0) || !Number.isInteger(processes) || processes < 1 || processes > 4) {
  console.error('Usage: npm run sim:long -- [minutes] [processes, 1 to 4]');
  process.exit(2);
}
const from = Number(process.env.BT_SIM_FROM ?? 1000);
const port = Number(process.env.BT_SERVER_PORT ?? 8240);
const codes = await Promise.all(
  Array.from({ length: processes }, (_, i) =>
    run(['tests/unit/sync/simulation.test.ts'], {
      BT_SIM_MINUTES: String(minutes),
      BT_SIM_FROM: String(from + i),
      BT_SIM_EVERY: String(processes),
      BT_SERVER_PORT: String(port + 10 * i),
    }),
  ),
);
process.exit(codes.some((c) => c !== 0) ? 1 : 0);
