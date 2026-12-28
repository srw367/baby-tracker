// Outings and walks (design outings-and-growth.md 4, F-14). Pure.
import type { Entry, OutingEntry, OutingType } from '../../domain/types';
import { isUsableTimer } from './timer-vm';

/** The types and their button words; titles and toasts say "Walk" (outingWord). */
export const OUTING_TYPES: ReadonlyArray<readonly [OutingType, string]> = [
  ['outing', 'Outing'],
  ['walk', 'Walk / hike'],
];

export const runningOuting = (list: Entry[]): OutingEntry | undefined =>
  list.find((e): e is OutingEntry => isUsableTimer(e) && e.kind === 'outing');
