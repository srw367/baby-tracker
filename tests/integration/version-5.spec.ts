// #226: the upgrade of a phone's version 4 data in WebKit (N-07.34 for version 5; data-model-and-storage.md 7.4.5 rule 5).
// Version 5 is written out as a number: it is the requirement. Synthetic data only.
import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { getAll, open } from './support';
import { storedAt } from './updating-support';

type Row = Record<string, unknown>;
// The frozen version 4 sample, read as a file: Playwright's loader won't import JSON through schema/v4.ts.
const v4Sample = JSON.parse(readFileSync(new URL('../fixtures/exports/v4-sample.json', import.meta.url), 'utf8')) as {
  exportedBy: string; entries: Row[]; places: Row[]; sharedSettings: Row[];
};
const local = (rows: object[]) => rows.map((r, i) => ({ ...(r as Row), dirty: 1, localSeq: i + 1 }));
const sorted = (rows: Row[]) => [...rows].sort((a, b) => String(a.id ?? a.key).localeCompare(String(b.id ?? b.key)));

test('N-07.34 from version 4 every raw record carries version 5 after the upgrade, and nothing else changed', async ({ page, context, baseURL }) => {
  const records = {
    entries: local(v4Sample.entries),
    places: local(v4Sample.places),
    sharedSettings: local(v4Sample.sharedSettings),
    deviceMeta: [{ key: 'deviceId', value: v4Sample.exportedBy }],
  };
  await storedAt(context, baseURL, page, 4, records);

  await open(page, baseURL);

  for (const store of ['entries', 'places', 'sharedSettings'] as const) {
    const expected = records[store].map((r) => ({ ...r, schemaVersion: 5 }));
    expect(sorted(await getAll<Row>(page, store)), store).toEqual(sorted(expected));
  }
});
