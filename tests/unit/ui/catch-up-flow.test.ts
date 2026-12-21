// #87 part B / F-22 catch-up save flow (docs/design/catch-up.md 5.2, 6.2, 10.2; ADR 0044): src/ui/view/catch-up-flow.ts.
// Cases F-22.58 (reconcile and retry), F-22.59 (warning confirmation), F-22.34 (zone change), F-22.15 (confirmation cleared by an edit).
// The flow runs over a FAKE repository (listByDay, newBatchIds, createBatch), so no Dexie is needed.
//
// Shapes the design leaves open; THESE TESTS FIX THEM:
//   saveCatchUp(repo, env, draft): Promise<Outcome>
//     env   = { now(): UtcMs; zone(): IanaZone; homeZone: IanaZone; unit: 'us' | 'metric' }
//     draft = { rows: CatchUpRow[] (see catch-up-vm.test.ts); day: LocalDay; zone: IanaZone; ids: Uuid[] | null; confirmedSig: string | null }
//             the flow mutates the draft: ids (minted once with repo.newBatchIds, kept for a retry, dropped on a ValidationError or
//             zone-changed), confirmedSig (set when warnings are first shown), zone (set when the phone zone changed)
//     Outcome.kind: 'blocked' (issues) | 'warned' (warnings) | 'zone-changed' | 'saved' (result, day: DayKey of the first start in homeZone)
//                 | 'saved-reconciled' (day; committed although the call failed; no Undo) | 'failed' (rows still there, retry allowed)
//                 | 'unknown' (the re-read failed: no retry)
//   warningSig(warnings) = sorted(key + ':' + code).join('|');   clearConfirmation(draft): confirmedSig = null and ids = null
// Hand-calculated: NOW = 2027-01-16T03:00Z = 10:00 PM EST 15 Jan. Day = Yesterday (14 Jan). A diaper at 6:10 PM EST 14 Jan = 23:10Z.
import { describe, expect, test } from 'vitest';
import type { Entry } from '../../../src/domain/types';
import { ValidationError } from '../../../src/repo/errors';
import { saveCatchUp, warningSig, clearConfirmation } from '../../../src/ui/view/catch-up-flow';
import { localDay, previousDay } from '../../../src/ui/view/time-vm';
import { buildDiaper, CHI, ID1, NOW, NY } from '../../fixtures/builders';

const YESTERDAY = previousDay(localDay(NOW, NY));
const at = (iso: string) => Date.parse(iso);
const UUIDS = Array.from({ length: 40 }, (_, i) => `00000000-0000-4000-8000-${(i + 1).toString(16).padStart(12, '0')}`);

type Call = { inputs: Array<{ kind: string; start?: number }>; opts: { expectedZone: string; ids?: readonly string[] } };
type Mode = 'ok' | 'commit-then-reject' | 'reject';
function fakeRepo() {
  const store = new Set<string>();
  const calls: Call[] = [];
  let minted = 0;
  const f = {
    store,
    calls,
    mode: 'ok' as Mode,
    existing: [] as Entry[],
    readFails: false,
    readsAfterSave: 0,
    newBatchIds(n: number) {
      const ids = UUIDS.slice(minted, minted + n);
      minted += n;
      return ids;
    },
    async listByDay(): Promise<Entry[]> {
      if (f.readFails && store.size === 0 && calls.length > 0) throw new Error('read failed');
      // stored batch ids come back as far-away solids entries so they never make a duplicate warning
      const stored = [...store].map((id) => ({ ...buildDiaper({ id }), kind: 'solids', start: at('2027-01-01T12:00:00Z') }) as unknown as Entry);
      return [...f.existing, ...stored];
    },
    async createBatch(inputs: Call['inputs'], opts: Call['opts']) {
      calls.push({ inputs, opts });
      const ids = opts.ids ?? [];
      if (f.mode === 'reject') throw new Error('storage failed');
      if (ids.some((id) => store.has(id))) throw new Error('repeated id'); // Dexie aborts the whole transaction
      for (const id of ids) store.add(id);
      if (f.mode === 'commit-then-reject') throw new Error('db timeout after commit');
      return { entries: ids.map((id) => ({ id }) as Entry), undo: { id: ids[0]!, before: null, batch: Object.freeze([...ids]) } };
    },
  };
  return f;
}

let n = 0;
const diaper = (t: string, over: Record<string, unknown> = {}) => ({
  key: `row${++n}`,
  kind: 'diaper',
  startText: t,
  startToggle: { ampm: 'PM', explicit: false },
  endText: '',
  endToggle: { ampm: 'PM', explicit: false },
  diaperType: 'wet',
  amountText: '',
  milk: null,
  sleepType: null,
  rating: null,
  side: null,
  ...over,
});
const draftOf = (rows: unknown[], over: Record<string, unknown> = {}) => ({ rows, day: YESTERDAY, zone: NY, ids: null as string[] | null, confirmedSig: null as string | null, ...over });
const envOf = (over: Record<string, unknown> = {}) => ({ now: () => NOW, zone: () => NY, homeZone: NY, unit: 'us' as const, ...over });
const run = (repo: ReturnType<typeof fakeRepo>, draft: ReturnType<typeof draftOf>, env = envOf()) => saveCatchUp(repo as never, env as never, draft as never) as Promise<Record<string, unknown> & { kind: string }>;
const rows3 = () => [diaper('600'), diaper('700'), diaper('800')];

describe('F-22.58 reconcile and retry', () => {
  test('F-22.58a createBatch commits then rejects: the re-read finds the ids, treated as saved, no Undo, no second createBatch', async () => {
    const repo = fakeRepo();
    repo.mode = 'commit-then-reject';
    const out = await run(repo, draftOf(rows3()));
    expect(out.kind).toBe('saved-reconciled');
    expect(out).not.toHaveProperty('result');
    expect(out.day).toBe('2027-01-14');
    expect(repo.calls).toHaveLength(1);
    expect(repo.store.size).toBe(3);
  });

  test('F-22.58b a rejection without a commit: none found -> failed ("try again"); the retry passes the same ids and stores each row once', async () => {
    const repo = fakeRepo();
    repo.mode = 'reject';
    const draft = draftOf(rows3());
    const first = await run(repo, draft);
    expect(first.kind).toBe('failed');
    expect(repo.store.size).toBe(0);
    expect(draft.ids).toHaveLength(3); // kept for the retry
    repo.mode = 'ok';
    const second = await run(repo, draft);
    expect(second.kind).toBe('saved');
    expect(repo.calls).toHaveLength(2);
    expect(repo.calls[1]!.opts.ids).toEqual(repo.calls[0]!.opts.ids);
    expect(repo.calls[0]!.opts.expectedZone).toBe(NY);
    expect(repo.store.size).toBe(3);
    expect(second.day).toBe('2027-01-14');
  });

  test('F-22.58c a late commit lands after the first failure: the retry hits the repeated id, nothing is doubled, and it is treated as saved', async () => {
    const repo = fakeRepo();
    repo.mode = 'reject';
    const draft = draftOf(rows3());
    expect((await run(repo, draft)).kind).toBe('failed');
    for (const id of draft.ids!) repo.store.add(id); // the late commit
    repo.mode = 'ok';
    const out = await run(repo, draft);
    expect(out.kind).toBe('saved-reconciled');
    expect(repo.store.size).toBe(3);
    expect(repo.calls).toHaveLength(2);
  });

  test('F-22.58d the re-read itself fails: kind unknown ("Check the timeline"), createBatch was called once, nothing retried', async () => {
    const repo = fakeRepo();
    repo.mode = 'reject';
    repo.readFails = true;
    const out = await run(repo, draftOf(rows3()));
    expect(out.kind).toBe('unknown');
    expect(repo.calls).toHaveLength(1);
  });

  test('F-22.58 ids are minted once per attempt with newBatchIds(plan.inputs.length): a joined feed is one id', async () => {
    const repo = fakeRepo();
    const out = await run(repo, draftOf([diaper('600'), diaper('700')]));
    expect(out.kind).toBe('saved');
    expect(repo.calls[0]!.opts.ids).toEqual(UUIDS.slice(0, 2));
  });

  test('F-22.58 a ValidationError from the repository: shown on the rows (kind blocked), ids dropped so the next attempt mints new ones', async () => {
    const repo = fakeRepo();
    const draft = draftOf(rows3());
    repo.createBatch = async (inputs, opts) => {
      repo.calls.push({ inputs, opts });
      throw new ValidationError([{ field: 'batch[1].details.type', code: 'bad-value' }]);
    };
    const out = await run(repo, draft);
    expect(out.kind).toBe('blocked');
    expect(JSON.stringify(out.issues)).toContain((draft.rows[1] as { key: string }).key);
    expect(draft.ids).toBeNull();
    expect(repo.store.size).toBe(0);
  });
});

describe('F-22.59 a confirmation is tied to the exact warnings shown', () => {
  const exDiaper = () => buildDiaper({ id: ID1, start: at('2027-01-14T23:12:00Z') }); // 6:12 PM EST 14 Jan
  test('F-22.59 warningSig is order-independent and built from key:code', () => {
    const a = { key: 'a', code: 'possible-duplicate' as const };
    const b = { key: 'b', code: 'long' as const };
    expect(warningSig([a, b])).toBe(warningSig([b, a]));
    expect(warningSig([a, b])).toBe('a:possible-duplicate|b:long');
    expect(warningSig([])).toBe('');
  });

  test('F-22.59 the first tap shows the warning and writes nothing; the second tap with the same warnings writes', async () => {
    const repo = fakeRepo();
    repo.existing = [exDiaper()];
    const draft = draftOf([diaper('610')]);
    const first = await run(repo, draft);
    expect(first.kind).toBe('warned');
    expect(repo.calls).toHaveLength(0);
    expect(draft.confirmedSig).toBe(warningSig(first.warnings as never));
    const second = await run(repo, draft);
    expect(second.kind).toBe('saved');
    expect(repo.calls).toHaveLength(1);
  });

  test('F-22.59 between the two taps existing gains an entry that adds a warning: no write, the new warnings shown, a third tap is needed', async () => {
    const repo = fakeRepo();
    repo.existing = [exDiaper()];
    const draft = draftOf([diaper('610', { key: 'x' }), diaper('800', { key: 'y' })]);
    const first = await run(repo, draft);
    expect(first.kind).toBe('warned');
    const sig1 = draft.confirmedSig;
    repo.existing = [exDiaper(), buildDiaper({ id: '22222222-2222-4222-8222-222222222222', start: at('2027-01-15T01:00:00Z') })]; // 8:00 PM EST: now duplicates row y
    const second = await run(repo, draft);
    expect(second.kind).toBe('warned');
    expect(repo.calls).toHaveLength(0);
    expect(draft.confirmedSig).not.toBe(sig1);
    const third = await run(repo, draft);
    expect(third.kind).toBe('saved');
    expect(repo.calls).toHaveLength(1);
  });

  test('F-22.59 between the two taps a warning vanishes: the changed set is shown again, no write', async () => {
    const repo = fakeRepo();
    repo.existing = [exDiaper(), buildDiaper({ id: '22222222-2222-4222-8222-222222222222', start: at('2027-01-15T01:00:00Z') })];
    const draft = draftOf([diaper('610'), diaper('800')]);
    expect((await run(repo, draft)).kind).toBe('warned');
    repo.existing = [exDiaper()];
    const second = await run(repo, draft);
    expect(second.kind).toBe('warned');
    expect(repo.calls).toHaveLength(0);
  });

  test('F-22.15 any row change clears the confirmation: after clearConfirmation the next tap shows the warnings again', async () => {
    const repo = fakeRepo();
    repo.existing = [exDiaper()];
    const draft = draftOf([diaper('610')]);
    expect((await run(repo, draft)).kind).toBe('warned');
    clearConfirmation(draft as never);
    expect(draft.confirmedSig).toBeNull();
    expect(draft.ids).toBeNull();
    expect((await run(repo, draft)).kind).toBe('warned');
    expect(repo.calls).toHaveLength(0);
  });
});

describe('F-22.34 the phone zone changes between typing and Save (D-10)', () => {
  test('F-22.34 Save stops once with zone-changed, rows re-resolve in the new zone, and the next Save passes the new expectedZone', async () => {
    const repo = fakeRepo();
    let zone = NY;
    const env = envOf({ zone: () => zone });
    const draft = draftOf([diaper('610')], { zone: NY }); // 6:10 PM on 14 Jan
    zone = CHI;
    const first = await run(repo, draft, env as never);
    expect(first.kind).toBe('zone-changed');
    expect(repo.calls).toHaveLength(0);
    expect(draft.zone).toBe(CHI);
    const second = await run(repo, draft, env as never);
    expect(second.kind).toBe('saved');
    expect(repo.calls).toHaveLength(1);
    expect(repo.calls[0]!.opts.expectedZone).toBe(CHI);
    expect(repo.calls[0]!.inputs[0]!.start).toBe(at('2027-01-15T00:10:00Z')); // 6:10 PM CST (UTC-6) on 14 Jan
  });
});

describe('F-22.15 blocked rows write nothing', () => {
  test('F-22.15 an issue returns blocked with the row key; createBatch and newBatchIds are not used', async () => {
    const repo = fakeRepo();
    const bad = diaper('610', { diaperType: null, key: 'bad' });
    const out = await run(repo, draftOf([bad, diaper('700')]));
    expect(out.kind).toBe('blocked');
    expect(JSON.stringify(out.issues)).toContain('bad');
    expect(repo.calls).toHaveLength(0);
  });
});
