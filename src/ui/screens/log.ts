// Dispatcher for the log routes (design 8.1). Sleep stays on the placeholder until #8.
import type { Screen } from '../context';
import { logBottle } from './log-bottle';
import { logDiaper } from './log-diaper';
import { logEdit } from './log-edit';
import { logFeed } from './log-feed';
import { logFeedEntry } from './log-feed-run';
import { logFeedPast } from './log-feed-past';
import { placeholder } from './placeholder';

export const log: Screen = (root, ctx, route) => {
  if (route.name !== 'log') return placeholder(root, ctx, route);
  if (route.kind === 'diaper') return route.id ? logEdit(root, ctx, route) : logDiaper(root, ctx, route);
  if (route.kind === 'feed') {
    if (route.id) return logFeedEntry(root, ctx, route);
    if (route.variant === 'bottle') return logBottle(root, ctx, route);
    if (route.variant === 'past') return logFeedPast(root, ctx, route);
    return logFeed(root, ctx, route);
  }
  return placeholder(root, ctx, route);
};
