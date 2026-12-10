// #30 item 3 (security review of #7, Sev 3): the repository enforces the bottle minimum, not only the form.
// The form already says "Between 0.5 and 32 oz." / "Between 5 and 1,000 ml." (design entry-logging-ui 4.5, 6.3, volumeInput),
// but data-model 5.1 only required `> 0`, so create() and update() accepted 0.01 oz. Minimum: 0.5 oz, 5 ml (inclusive).
// The maximum stays 32 oz / 1,000 ml and at most 2 decimals (F-01.2). Existing F-01.2 tests keep passing.
import { describe, expect, test } from 'vitest';
import { validateEntry } from '../../../src/domain/validate';
import { ValidationError } from '../../../src/repo/errors';
import { buildBottle, NOW } from '../../fixtures/builders';
import { openHarness } from '../../fixtures/harness';

type Amount = { value: number; unit: 'oz' | 'ml' };
const bottle = (amount: Amount) => ({ kind: 'feed' as const, details: { method: 'bottle' as const, milk: 'formula' as const, amount } });
const check = (amount: Amount, mode: 'user' | 'import') =>
  validateEntry(buildBottle({ details: { method: 'bottle', milk: 'formula', amount } }), { now: NOW, mode }).map((i) => `${i.field}/${i.code}`);

const TOO_SMALL: Array<[string, Amount]> = [
  ['0.01 oz', { value: 0.01, unit: 'oz' }],
  ['0.25 oz', { value: 0.25, unit: 'oz' }],
  ['0.49 oz', { value: 0.49, unit: 'oz' }],
  ['0.4 oz', { value: 0.4, unit: 'oz' }],
  ['0.5 ml', { value: 0.5, unit: 'ml' }],
  ['4 ml', { value: 4, unit: 'ml' }],
  ['4.99 ml', { value: 4.99, unit: 'ml' }],
];
const OK: Array<[string, Amount]> = [
  ['0.5 oz (the minimum)', { value: 0.5, unit: 'oz' }],
  ['0.51 oz', { value: 0.51, unit: 'oz' }],
  ['5 ml (the minimum)', { value: 5, unit: 'ml' }],
  ['5.01 ml', { value: 5.01, unit: 'ml' }],
  ['32 oz (the maximum)', { value: 32, unit: 'oz' }],
  ['1000 ml (the maximum)', { value: 1000, unit: 'ml' }],
];

describe('F-01.18 validateEntry: the bottle minimum is 0.5 oz / 5 ml, in both modes', () => {
  test.each(TOO_SMALL)('F-01.18 %s is details.amount.value/out-of-range (user mode and import mode)', (_label, amount) => {
    expect(check(amount, 'user')).toEqual(['details.amount.value/out-of-range']);
    expect(check(amount, 'import')).toEqual(['details.amount.value/out-of-range']);
  });
  test.each(OK)('F-01.18 %s is accepted', (_label, amount) => {
    expect(check(amount, 'user')).toEqual([]);
    expect(check(amount, 'import')).toEqual([]);
  });
  test('F-01.18 the minimum is per unit: 5 oz is fine, 0.5 ml is not', () => {
    expect(check({ value: 5, unit: 'oz' }, 'user')).toEqual([]);
    expect(check({ value: 0.5, unit: 'ml' }, 'user')).toEqual(['details.amount.value/out-of-range']);
  });
});

describe('F-01.18 the repository refuses a bottle below the minimum and writes nothing', () => {
  test.each(TOO_SMALL)('F-01.18 create() of %s is a ValidationError (details.amount.value/out-of-range); the table stays empty', async (_label, amount) => {
    const h = await openHarness();
    const err = await h.entries.create(bottle(amount)).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ValidationError);
    expect((err as ValidationError).issues).toEqual([{ field: 'details.amount.value', code: 'out-of-range' }]);
    expect(await h.db.entries.count()).toBe(0);
  });

  test.each(OK)('F-01.18 create() of %s is stored exactly as entered', async (_label, amount) => {
    const h = await openHarness();
    const { entry } = await h.entries.create(bottle(amount));
    expect((await h.db.entries.get(entry.id))!.details).toEqual({ method: 'bottle', milk: 'formula', amount });
  });

  test.each(TOO_SMALL)('F-01.18 update() of an existing bottle to %s is refused; the stored bottle is unchanged', async (_label, amount) => {
    const h = await openHarness();
    const { entry } = await h.entries.create(bottle({ value: 4, unit: 'oz' }));
    const before = await h.db.entries.get(entry.id);
    h.clock.advance(60_000);
    await expect(h.entries.update(entry.id, { details: { method: 'bottle', milk: 'formula', amount } })).rejects.toBeInstanceOf(ValidationError);
    expect(await h.db.entries.get(entry.id)).toEqual(before);
  });

  test('F-01.18 update() to exactly 0.5 oz is accepted', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.create(bottle({ value: 4, unit: 'oz' }));
    const { entry: after } = await h.entries.update(entry.id, { details: { method: 'bottle', milk: 'formula', amount: { value: 0.5, unit: 'oz' } } });
    expect(after.details).toEqual({ method: 'bottle', milk: 'formula', amount: { value: 0.5, unit: 'oz' } });
  });

  test('F-01.18 the client range message and the repository agree on the boundary: 0.5 oz passes both, 0.49 oz fails both', async () => {
    const h = await openHarness();
    await expect(h.entries.create(bottle({ value: 0.5, unit: 'oz' }))).resolves.toBeDefined();
    await expect(h.entries.create(bottle({ value: 0.49, unit: 'oz' }))).rejects.toBeInstanceOf(ValidationError);
  });
});
