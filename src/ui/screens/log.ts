// Dispatcher for the log routes (design 8.1).
import type { Screen } from '../context';
import { logBottle } from './log-bottle';
import { logCare } from './log-care';
import { logDiaper } from './log-diaper';
import { logEdit } from './log-edit';
import { logFeed } from './log-feed';
import { logFeedEntry } from './log-feed-run';
import { logFeedPast } from './log-feed-past';
import { logGrowth } from './log-growth';
import { logOuting } from './log-outing';
import { logOutingPast } from './log-outing-past';
import { logOutingEntry } from './log-outing-run';
import { logSleep } from './log-sleep';
import { logSleepPast } from './log-sleep-past';
import { logSleepEntry } from './log-sleep-run';
import { logSolids } from './log-solids';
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
  if (route.kind === 'sleep') {
    if (route.id) return logSleepEntry(root, ctx, route);
    if (route.variant === 'past') return logSleepPast(root, ctx, route);
    return logSleep(root, ctx, route);
  }
  if (route.kind === 'solids') return logSolids(root, ctx, route);
  if (route.kind === 'medicine' || route.kind === 'temperature') return logCare(root, ctx, route);
  if (route.kind === 'growth') return route.id ? logEdit(root, ctx, route) : logGrowth(root, ctx, route);
  if (route.id) return logOutingEntry(root, ctx, route);
  if (route.variant === 'past') return logOutingPast(root, ctx, route);
  return logOuting(root, ctx, route);
};
