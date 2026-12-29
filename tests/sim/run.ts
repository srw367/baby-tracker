// Random runs of the world: the steps a seed gives, one run, and the shortest list of steps that still shows a fault.
import { Rng } from './rng';
import type { SimServer } from './server';
import { Fault, World } from './world';
import type { Op, Stats, WorldOptions } from './world';

type Weights = Record<string, number>;

/** What happens in most runs: two parents logging, and a network that does what it likes. */
const BASE: Weights = {
  new: 10, timer: 4, side: 2, stop: 4, edit: 9, detail: 4, move: 2, del: 5, undo: 3, batch: 1,
  answer: 4, open: 2, hide: 2, resume: 1, sync: 6, fire: 6,
  net: 40, late: 3, offline: 3, race: 4, restart: 2, connect: 1,
  'phone-clock': 1, 'phone-zone': 1, day: 0.3,
};

/** Each seed takes one of these, so that the rare things happen often enough in some runs. */
export const PROFILES: Record<string, Weights> = {
  everyday: {},
  server: { snap: 3, restore: 2.5, newid: 0.5, kill: 0.3, crash: 0.3, sclock: 1, revoke: 0.5, connect: 3 },
  phones: { evict: 1.5, psnap: 3, prestore: 2, wipe: 0.7, export: 2, import: 3, connect: 4, revoke: 0.5, bound: 0.15 },
  settings: { zone: 4, temploc: 3, parent: 3, baby: 3, 'place-add': 4, 'place-rename': 4, 'place-remove': 3, export: 1, import: 2, snap: 1, restore: 1 },
  limits: { full: 2, notfull: 2.5, diskfull: 2, bound: 0.1, kill: 0.2 },
  versions: { oldrec: 2, newer: 0.7, restore: 0.5, snap: 1 },
  big: { bulk: 0.6, snap: 1, restore: 0.8, full: 0.3, notfull: 0.6, psnap: 0.5, prestore: 0.3 },
};

export interface Script {
  seed: number;
  profile: string;
  ops: Op[];
}

/** The steps of a seed. They depend on the seed alone. */
export function script(seed: number, length?: number): Script {
  const rng = new Rng(seed);
  const names = Object.keys(PROFILES);
  const profile = names[seed % names.length]!;
  const weights = { ...BASE, ...PROFILES[profile], unrelated: 0.15 };
  const kinds = Object.entries(weights);
  const total = kinds.reduce((sum, [, w]) => sum + w, 0);
  const one = (kind: string): Op => [kind, rng.int(1_000_000), rng.int(1_000_000), rng.int(1_000_000)];
  const random = (): Op => {
    let at = (rng.u32() / 0x1_0000_0000) * total;
    for (const [kind, w] of kinds) if ((at -= w) < 0) return one(kind);
    return one('net');
  };
  // Both phones log a little before they connect (a first sync of two histories), or one of them connects late.
  const start: Op[] = [];
  const connect = (who: number): Op => ['connect', who, rng.int(1000), rng.int(1000)];
  const style = rng.int(4);
  if (style === 0) start.push(connect(0), connect(1));
  for (let i = rng.int(8); i > 0; i--) {
    const kind = ['new', 'new', 'timer', 'edit', 'del', 'place-add', 'zone', 'export', 'import'][rng.int(9)]!;
    start.push(one(kind));
  }
  if (profile === 'big') start.push(['bulk', rng.int(2), 0, 1 + rng.int(7)]);
  if (style === 1) start.push(connect(0), connect(1));
  if (style === 2) start.push(connect(0));
  if (style === 3) start.push(connect(1), ['export', 1, 0, 0], ['import', 0, 0, 0]);
  const steps = length ?? (profile === 'big' ? 45 : 90 + rng.int(90));
  return { seed, profile, ops: [...start, ...Array.from({ length: steps }, random)] };
}

export interface Outcome {
  fault: Fault | null;
  trace: string[];
  stats: Stats;
  fingerprint: string;
}

export async function play(server: SimServer, seed: number, ops: Op[], opts: WorldOptions = {}): Promise<Outcome> {
  const world = new World(server, seed, opts);
  let fault: Fault | null = null;
  let fingerprint = '';
  try {
    await world.setup();
    for (const op of ops) await world.step(op);
    await world.finish();
    fingerprint = await world.fingerprint();
  } catch (e) {
    // Anything that is not a named fault is one too: the harness itself or the app threw.
    fault = e instanceof Fault ? e : new Fault('threw', `${(e as Error).stack ?? String(e)}`);
  } finally {
    await world.close();
  }
  return { fault, trace: world.trace, stats: world.stats, fingerprint };
}

/** The shortest list of steps found that still ends in a fault of the same kind (chunks are taken out, then single steps). */
export async function shrink(server: SimServer, seed: number, ops: Op[], kind: string, seconds: number, opts: WorldOptions = {}): Promise<Op[]> {
  const until = performance.now() + seconds * 1000;
  let best = ops;
  for (let size = Math.ceil(best.length / 2); size >= 1 && performance.now() < until; ) {
    let smaller = false;
    for (let at = 0; at < best.length && performance.now() < until; ) {
      const trial = [...best.slice(0, at), ...best.slice(at + size)];
      if ((await play(server, seed, trial, opts)).fault?.kind === kind) {
        best = trial;
        smaller = true;
      } else at += size;
    }
    if (!smaller) size = size === 1 ? 0 : Math.ceil(size / 2);
  }
  return best;
}
