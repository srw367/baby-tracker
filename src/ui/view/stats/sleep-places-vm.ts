// Sleep by location, from figures to the words of the two tables, the sentence and the note (S-16; design
// stats-and-charts.md 4.7; decision 438: rows are places). Pure. The words never judge a place.
import type { Figure, Figures, placeFigures } from '../../../domain/stats/places';
import { held, score } from './settling-vm';
import type { Which } from './settling-vm';
import { count, duration, minutes } from './shared';

type PlaceFigures = ReturnType<typeof placeFigures>;

export interface PlaceCell {
  value: string;
  /** What is behind the figure, or null. */
  behind: string | null;
}
export interface PlaceTable {
  /** The first cell is that of the column of places. */
  head: string[];
  rows: { place: string; cells: PlaceCell[] }[];
}

/** Both sides need this many entries before they are compared. */
const LEAST_COMPARED = 3;

export function sleepPlacesVm(figures: PlaceFigures, which: Which): { compare: PlaceTable; byPlace: PlaceTable; sentence: string | null; notes: string[] } {
  const naps = which === 'nap';
  const { home, away, places } = figures[which];
  const head = ['', 'Put-down', 'To put down', naps ? 'Nap length' : "Whole night's sleep"];

  // A night's entries are said only where they are not one to a night.
  const behind = (f: Figure): string => {
    if (naps) return held(count(f.count, 'nap', 'naps'));
    const nights = held(count(f.count, 'night', 'nights'));
    return f.entries === f.count ? nights : `${nights} (${held(count(f.entries, 'entry', 'entries'))})`;
  };
  const cell = (f: Figure, value: (mean: number) => string): PlaceCell =>
    f.mean === null ? { value: '–', behind: null } : { value: value(f.mean), behind: behind(f) };
  // "9 h 40 min" may break between the hours and the minutes only.
  const time = (min: number): string => duration(min).replace(/(\d+) (h|min)/g, '$1\u00a0$2');
  const row = (place: string, f: Figures) => ({
    place,
    cells: [cell(f.putDown, score), cell(f.settle, (m) => time(Math.round(m))), cell(f.length, (ms) => time(minutes(ms)))],
  });

  let sentence: string | null = null;
  const [h, a] = [home.putDown, away.putDown];
  if (h.entries >= LEAST_COMPARED && a.entries >= LEAST_COMPARED) {
    // The difference of the two figures as shown.
    const difference = Math.round(a.mean! * 10) - Math.round(h.mean! * 10);
    const was = difference === 0 ? 'the same' : `${Math.abs(difference) / 10} ${difference > 0 ? 'higher' : 'lower'}`;
    sentence = `Away, put-down was ${was} (${held(`${score(a.mean!)} from ${a.entries}`)}, ${held(`Home ${score(h.mean!)} from ${h.entries}`)}).`;
  }

  const left = naps ? 0 : figures.night.twoPlaces;
  return {
    compare: { head, rows: [row('Home', home), row('Away', away)] },
    byPlace: { head, rows: places.map((p) => row(p.name, p)) },
    sentence,
    notes: left ? [`Whole night's sleep leaves out ${count(left, 'night', 'nights')} with sleep at two places.`] : [],
  };
}
