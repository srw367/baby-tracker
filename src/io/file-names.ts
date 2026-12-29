// Export file names (design export-import 4.2): baby-tracker-YYYY-MM-DD-HHmm.json, .txt or .csv, the time in the HOME zone.
// No names, no device id, nothing personal.
import type { IanaZone, UtcMs } from '../domain/types';
import { toLocalParts } from '../time/zones';

const pad = (n: number, width: number): string => String(n).padStart(width, '0');

export function exportFileName(now: UtcMs, homeZone: IanaZone, ext: 'json' | 'txt' | 'csv'): string {
  const p = toLocalParts(now, homeZone);
  return `baby-tracker-${pad(p.year, 4)}-${pad(p.month, 2)}-${pad(p.day, 2)}-${pad(p.hour, 2)}${pad(p.minute, 2)}.${ext}`;
}

/**
 * A test backup is marked only by its name (#216). A build refuses such a file unless its own backups are named that
 * way, which is so in the test build alone (ADR 0062).
 */
export function isForeignTestFile(name: string): boolean {
  const isTest = (n: string) => n.toLowerCase().startsWith('test-');
  return isTest(name) && !isTest(exportFileName(0, 'UTC', 'json'));
}
