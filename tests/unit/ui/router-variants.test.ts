// #7 routes (design entry-logging-ui 8.1): the bottle and past-feed variants. N-04.5.
// Route type: { name: 'log'; kind; id?; variant?: 'bottle' | 'past' }. `variant` is accepted only for
// feed/bottle, feed/past and sleep/past, and never with an id; anything else goes Home.
import { describe, expect, test } from 'vitest';
import { formatRoute, parseRoute } from '../../../src/ui/router';

const ID = '11111111-1111-4111-8111-111111111111';

describe('N-04.5 log route variants', () => {
  test.each([
    ['#/log/feed/bottle', { name: 'log', kind: 'feed', variant: 'bottle' }],
    ['#/log/feed/past', { name: 'log', kind: 'feed', variant: 'past' }],
    ['#/log/sleep/past', { name: 'log', kind: 'sleep', variant: 'past' }],
  ])('N-04.5 %s parses and formats back to the same hash', (hash, route) => {
    expect(parseRoute(hash)).toEqual(route);
    expect(formatRoute(route as never)).toBe(hash);
  });
  test('N-04.5 the running-feed route #/log/feed/<uuid> is still an id route, not a variant', () => {
    expect(parseRoute(`#/log/feed/${ID}`)).toEqual({ name: 'log', kind: 'feed', id: ID });
    expect(formatRoute({ name: 'log', kind: 'feed', id: ID })).toBe(`#/log/feed/${ID}`);
  });
  test.each([
    '#/log/diaper/bottle',
    '#/log/diaper/past',
    '#/log/feed/other',
    '#/log/sleep/bottle',
    '#/log/feed/bottle/extra',
    `#/log/feed/bottle/${ID}`,
    '#/log/feed/Bottle',
  ])('N-04.5 %s is not a route, so Home', (hash) => {
    expect(parseRoute(hash)).toEqual({ name: 'home' });
  });
});
