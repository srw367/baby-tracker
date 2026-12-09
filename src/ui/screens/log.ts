// Dispatcher for the log routes (design 8.1). Feeds and sleep stay on the placeholder until #7 and #8.
import type { Screen } from '../context';
import { logDiaper } from './log-diaper';
import { logEdit } from './log-edit';
import { placeholder } from './placeholder';

export const log: Screen = (root, ctx, route) => {
  if (route.name === 'log' && route.kind === 'diaper') return route.id ? logEdit(root, ctx, route) : logDiaper(root, ctx, route);
  return placeholder(root, ctx, route);
};
