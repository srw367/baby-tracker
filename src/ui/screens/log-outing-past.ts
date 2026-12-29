// Log a past outing or walk (design outings-and-growth.md 4.1, F-14): the past form, with Location above Save.
import type { OutingType } from '../../domain/types';
import { OUTING_TYPES } from '../view/outing-vm';
import { outingWord } from '../view/timer-vm';
import type { Screen } from '../context';
import { pastIntervalScreen } from './past-interval';

export const logOutingPast: Screen = pastIntervalScreen<OutingType>({
  kind: 'outing',
  title: 'Past outing',
  typeLabel: 'Type',
  types: OUTING_TYPES,
  mainLocation: true,
  noun: outingWord,
  part: () => ({ details: (type) => ({ type }) }),
});
