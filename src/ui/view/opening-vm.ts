// The lines of the "Opening times" list (#325, design pwa-shell.md 14.4), word for word, from numbers and fixed words only.
import type { OpeningRow } from '../opening-log';

export interface OpeningLine {
  first: string;
  second: string | null;
  third: string[];
}

const PARTS = ['App files', 'Update check', 'Saved data', 'First screen'];
const SECOND_FROM_MS = 1000;
const SLOW_FROM_MS = 2000;
const THIRD_FROM_MS = 500;

/** One decimal; from 100 s, whole seconds. The space is one a line can't break at. */
function seconds(ms: number): string {
  const tenths = Math.round(ms / 100);
  return `${tenths < 1000 ? (tenths / 10).toFixed(1) : Math.round(ms / 1000)}\u00a0s`;
}

/** The time as the line shows it, in ms: "slow" and the parts must agree with the number next to them. */
const shown = (ms: number) => Math.round(ms / 100) * 100;

/** The phone's own clock, not the home zone's: it has to match the clock in a screenshot. */
function clockText(t: number): string {
  const d = new Date(t);
  const day = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  return `${day}, ${d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`;
}

function outcome(row: OpeningRow, done: boolean, total: number): string {
  const time = seconds(total);
  if (row.why === 'update') return `${time}, then started again for a new version`;
  if (done) return shown(total) >= SLOW_FROM_MS ? `${time}, slow` : time;
  if (row.why === 'left') return `left while opening, after ${time}`;
  return `${row.why === 'error' ? 'did not open' : 'did not finish'}, ${time} or more`;
}

function partsText(marks: number[]): string {
  const parts = marks.map((m, i) => `${PARTS[i]} ${seconds(m - (marks[i - 1] ?? 0))}`);
  if (marks.length < PARTS.length) parts.push(`${PARTS[marks.length]} not finished`);
  return parts.join(' · ');
}

function sentences(row: OpeningRow, done: boolean): string[] {
  const out: string[] = [];
  const w = row.worker;
  if (w === 'silent') out.push('No details from the phone for this opening.');
  else if (w === 'none') out.push('The app was loaded from the server.');
  else if (w) {
    if (w.server >= 1) out.push(`${w.server} ${w.server === 1 ? 'file' : 'files'} came from the server.`);
    if (w.wait >= THIRD_FROM_MS) out.push(`The phone took ${seconds(w.wait)} to start the app.`);
    // With a file from the server, the reading time holds the network too: the server line says enough.
    if (w.read >= THIRD_FROM_MS && w.server === 0) out.push(`The phone took ${seconds(w.read)} to read the app.`);
  }
  if (row.blocked) out.push('Another open copy of the app held the data.');
  if (done && row.why === 'left') out.push('The app was left while it opened.');
  return out;
}

export function openingLines(rows: OpeningRow[]): OpeningLine[] {
  return rows.map((row) => {
    const done = row.marks.length === PARTS.length;
    const total = done ? row.marks[PARTS.length - 1]! : row.seen;
    const long = shown(total) >= SECOND_FROM_MS;
    return {
      first: `${clockText(row.t)} · ${outcome(row, done, total)}`,
      second: long ? partsText(row.marks) : null,
      third: long ? sentences(row, done) : [],
    };
  });
}
