// Where an edit screen goes after Save or Delete: back to the timeline when that is where it was opened from, else Home (#11).
import type { AppContext, Route } from './context';

export function returnRoute(ctx: Pick<AppContext, 'nav'>): Route {
  const p = ctx.nav.previous();
  return p !== null && p.name === 'timeline' ? p : { name: 'home' };
}
