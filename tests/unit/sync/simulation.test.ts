// The simulation of docs/design/sync-and-server.md section 13 (tests/sim/): two phones and the real server, random
// steps from a seed. A fixed set of seeds runs with the other tests; `npm run sim` runs it, `npm run sim:long` runs
// new seeds for minutes in parallel. Needs the server's Python (server/README.md) and is skipped without it, unless
// BT_SIM_REQUIRE=1. BT_SIM_SEED=n (or n,m,...) runs those seeds and shows its shortest history if it fails.
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { play, script, shrink } from '../../sim/run';
import { python, startServer, type SimServer } from '../../sim/server';

const env = process.env;
const chosen = env.BT_SIM_SEED === undefined ? null : env.BT_SIM_SEED.split(',').map(Number);
const minutes = Number(env.BT_SIM_MINUTES ?? 0);
const from = Number(env.BT_SIM_FROM ?? 1);
const every = Number(env.BT_SIM_EVERY ?? 1);
/** The fixed set: about a minute. */
const SHORT = Array.from({ length: 42 }, (_, i) => i + 1);

if (!python && env.BT_SIM_REQUIRE === '1') throw new Error('BT_SIM_REQUIRE=1 and no Python with the server packages was found');

describe.skipIf(!python)('SYNC D-02 D-04 D-05 D-07 simulation of two phones and the server', () => {
  let server: SimServer;
  beforeAll(async () => {
    server = await startServer();
  }, 60_000);
  afterAll(async () => {
    await server?.stop();
  });

  async function report(seed: number, kind: string): Promise<string> {
    const { ops, profile } = script(seed);
    const short = await shrink(server, seed, ops, kind, Number(env.BT_SIM_SHRINK ?? 45));
    const again = await play(server, seed, short);
    return `seed ${seed} (${profile}), ${short.length} of ${ops.length} steps\n${again.fault?.message}\n${again.trace.join('\n')}`;
  }

  test(
    'SYNC D-04 D-05 D-07 nothing is lost, silently changed or brought back',
    async () => {
      const found = new Map<string, number[]>();
      const totals = { runs: 0, steps: 0, requests: 0, versions: 0 };
      const did: Record<string, number> = {};
      const reached: Record<string, number> = {};
      const until = performance.now() + minutes * 60_000;
      const seeds = function* () {
        if (chosen) yield* chosen;
        else if (minutes > 0) for (let s = from; performance.now() < until; s += every) yield s;
        else yield* SHORT;
      };
      for (const seed of seeds()) {
        if (env.BT_SIM_VERBOSE) console.log(`seed ${seed} ${script(seed).profile}`);
        const run = await play(server, seed, script(seed).ops);
        totals.runs++;
        totals.steps += run.stats.steps;
        totals.requests += run.stats.requests;
        totals.versions += run.stats.versions;
        for (const [k, n] of Object.entries(run.stats.did)) did[k] = (did[k] ?? 0) + n;
        for (const [k, n] of Object.entries(run.stats.reached)) reached[k] = (reached[k] ?? 0) + n;
        if (run.fault) {
          const kind = run.fault.kind;
          if (!found.has(kind)) found.set(kind, []);
          found.get(kind)!.push(seed);
          console.log(`FAULT seed ${seed} ${run.fault.message.slice(0, 600)}`);
        }
      }
      console.log(`SIM ${JSON.stringify(totals)}`);
      if (minutes > 0) console.log(`SIM steps by kind ${JSON.stringify(did)}`);
      console.log(`SIM reached ${JSON.stringify(reached)}`);
      const faults: string[] = [];
      for (const [kind, seeds] of found) faults.push(`${kind}: seeds ${seeds.slice(0, 12).join(', ')}${seeds.length > 12 ? ' ...' : ''}\n${await report(seeds[0]!, kind)}`);
      expect(faults.join('\n\n')).toBe('');
    },
    (minutes + 20) * 60_000,
  );

  // #270: an Undo left one phone with two running timers of a kind, and the app refused the backup it had just made.
  test.skipIf(minutes > 0 || chosen !== null)('SYNC D-09 F-04 seed 267067: a phone can import the backup it made', async () => {
    const run = await play(server, 267067, script(267067).ops);
    expect(run.fault?.message ?? '').toBe('');
  }, 60_000);

  // #297: versions with the same JSON share one question; an answer about an older one also hid the later conflict.
  // In 8800030 the later one is made on another server, which the phones joined after the answer.
  test.skipIf(minutes > 0 || chosen !== null).each([5051266, 5051798, 8800030])('SYNC D-04 D-12 #297 seed %i: a later conflict with the same version is asked', async (seed) => {
    const run = await play(server, seed, script(seed).ops);
    expect(run.fault?.message ?? '').toBe('');
  }, 60_000);

  // #297: a whole phone restored to an older day asks, and the one that had answered does not: the check allows that.
  test.skipIf(minutes > 0 || chosen !== null).each([5052651, 5052679])('SYNC D-04 D-12 #297 seed %i: after a whole-phone restore only the restored phone asks', async (seed) => {
    const run = await play(server, seed, script(seed).ops);
    expect(run.fault?.message ?? '').toBe('');
  }, 60_000);

  test.skipIf(minutes > 0 || chosen !== null)('a seed repeats a run exactly', async () => {
    const steps = script(2).ops;
    const first = await play(server, 2, steps);
    const second = await play(server, 2, steps);
    expect(second.trace).toEqual(first.trace);
    expect(second.fingerprint).toBe(first.fingerprint);
  }, 60_000);
});
