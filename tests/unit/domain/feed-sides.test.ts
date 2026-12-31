// #57, design outings-and-growth.md 8.2, 8.5 and 9.6; ADR 0054: the pure operations on the sides of a stopped feed.
// Every expected instant is written by hand from the fixtures (tests/fixtures/feed-sides.ts).
import { describe, expect, test } from 'vitest';
import {
  addSwitch,
  checkSides,
  moveSwitch,
  removeSwitch,
  setEnd,
  setSide,
  setStart,
  sidesPatch,
} from '../../../src/domain/feed-sides';
import type { BreastSegment } from '../../../src/domain/types';
import { CHI, NY, d, feedA, feedB, feedC, frozen, manySides, sd, z } from '../../fixtures/feed-sides';

const NOW = z('15:00'); // 10:00 AM EST on 15 Jan 2027

/** Sides with odd milliseconds: 9:00:00.123, 9:10:42.007, 9:20:13.999, 9:31:00.001 PM. */
const exact = (): BreastSegment[] => [
  sd('left', z('02:00:00.123'), z('02:10:42.007')),
  sd('right', z('02:10:42.007'), z('02:20:13.999')),
  sd('left', z('02:20:13.999'), z('02:31:00.001')),
];
/** Four touching sides: L 9:00-9:05, R 9:05-9:12, L 9:12-9:18, R 9:18-9:25. */
const four = (): BreastSegment[] => [
  sd('left', z('02:00'), z('02:05')),
  sd('right', z('02:05'), z('02:12')),
  sd('left', z('02:12'), z('02:18')),
  sd('right', z('02:18'), z('02:25')),
];
/** Several breaks: L 9:00-9:05, R 9:10-9:15, L 9:15-9:20 (touching), R 9:30-9:35. */
const breaks = (): BreastSegment[] => [
  sd('left', z('02:00'), z('02:05')),
  sd('right', z('02:10'), z('02:15')),
  sd('left', z('02:15'), z('02:20')),
  sd('right', z('02:30'), z('02:35')),
];

describe('F-07.40 setSide, moveSwitch, addSwitch and removeSwitch on touching sides', () => {
  test('F-07.40 moving the first switch of A to 9:12 gives 9:00-9:12, 9:12-9:20, 9:20-9:31; the input is unchanged', () => {
    const input = frozen(feedA());
    expect(moveSwitch(input, 1, z('02:12'))).toEqual({
      ok: true,
      sides: [sd('left', z('02:00'), z('02:12')), sd('right', z('02:12'), z('02:20')), sd('left', z('02:20'), z('02:31'))],
    });
    expect(input).toEqual(feedA());
  });

  test('F-07.40 setSide changes the side of that entry only; every time and zone stays to the millisecond', () => {
    const input = frozen(exact());
    expect(setSide(input, 1, 'left')).toEqual([exact()[0], { ...exact()[1]!, side: 'left' }, exact()[2]]);
    expect(setSide(input, 0, 'right')).toEqual([{ ...exact()[0]!, side: 'right' }, exact()[1], exact()[2]]);
    expect(input).toEqual(exact());
  });

  test('F-07.40 moveSwitch changes only the two times at that switch; the others keep their milliseconds', () => {
    const input = frozen(exact());
    expect(moveSwitch(input, 2, z('02:25'))).toEqual({
      ok: true,
      sides: [
        sd('left', z('02:00:00.123'), z('02:10:42.007')),
        sd('right', z('02:10:42.007'), z('02:25')),
        sd('left', z('02:25'), z('02:31:00.001')),
      ],
    });
    expect(input).toEqual(exact());
  });

  test('F-07.40 addSwitch in the first side of A splits it and gives the new part the other side', () => {
    const input = frozen(feedA());
    expect(addSwitch(input, z('02:05'))).toEqual({
      ok: true,
      sides: [
        sd('left', z('02:00'), z('02:05')),
        sd('right', z('02:05'), z('02:10')),
        sd('right', z('02:10'), z('02:20')),
        sd('left', z('02:20'), z('02:31')),
      ],
    });
    expect(input).toEqual(feedA());
  });

  test('F-07.40 addSwitch in the last side of A', () => {
    expect(addSwitch(frozen(feedA()), z('02:25'))).toEqual({
      ok: true,
      sides: [
        sd('left', z('02:00'), z('02:10')),
        sd('right', z('02:10'), z('02:20')),
        sd('left', z('02:20'), z('02:25')),
        sd('right', z('02:25'), z('02:31')),
      ],
    });
  });

  test('F-07.40 removeSwitch of a touching side: the side before runs on to its end', () => {
    const input = frozen(exact());
    expect(removeSwitch(input, 1)).toEqual([
      sd('left', z('02:00:00.123'), z('02:20:13.999')),
      sd('left', z('02:20:13.999'), z('02:31:00.001')),
    ]);
    expect(removeSwitch(input, 2)).toEqual([exact()[0], sd('right', z('02:10:42.007'), z('02:31:00.001'))]);
    expect(input).toEqual(exact());
  });

  test('F-07.40 a feed of one side: setSide, addSwitch and removeSwitch of the added switch', () => {
    const one = frozen([sd('left', z('02:00'), z('02:20'))]);
    expect(setSide(one, 0, 'right')).toEqual([sd('right', z('02:00'), z('02:20'))]);
    const added = addSwitch(one, z('02:07'));
    expect(added).toEqual({ ok: true, sides: [sd('left', z('02:00'), z('02:07')), sd('right', z('02:07'), z('02:20'))] });
    expect(removeSwitch(frozen([sd('left', z('02:00'), z('02:07')), sd('right', z('02:07'), z('02:20'))]), 1)).toEqual([sd('left', z('02:00'), z('02:20'))]);
  });

  test('F-07.40 a feed of two sides: move the switch and remove it', () => {
    const two = frozen([sd('left', z('02:00'), z('02:10')), sd('right', z('02:10'), z('02:20'))]);
    expect(moveSwitch(two, 1, z('02:04'))).toEqual({ ok: true, sides: [sd('left', z('02:00'), z('02:04')), sd('right', z('02:04'), z('02:20'))] });
    expect(removeSwitch(two, 1)).toEqual([sd('left', z('02:00'), z('02:20'))]);
  });

  test('F-07.40 a feed of four sides: move a middle switch, remove a middle and the last one', () => {
    const input = frozen(four());
    expect(moveSwitch(input, 2, z('02:14'))).toEqual({
      ok: true,
      sides: [sd('left', z('02:00'), z('02:05')), sd('right', z('02:05'), z('02:14')), sd('left', z('02:14'), z('02:18')), sd('right', z('02:18'), z('02:25'))],
    });
    expect(removeSwitch(input, 2)).toEqual([sd('left', z('02:00'), z('02:05')), sd('right', z('02:05'), z('02:18')), sd('right', z('02:18'), z('02:25'))]);
    expect(removeSwitch(input, 3)).toEqual([sd('left', z('02:00'), z('02:05')), sd('right', z('02:05'), z('02:12')), sd('left', z('02:12'), z('02:25'))]);
    expect(input).toEqual(four());
  });
});

describe('F-07.41 refusals', () => {
  test.each([
    ['on the start of the side before', '02:00'],
    ['before it', '01:59'],
    ['on the end of the moved side', '02:20'],
    ['after it', '02:25'],
  ])('F-07.41 moveSwitch %s is outside, with the limits 9:00 and 9:20', (_name, at) => {
    const input = frozen(feedA());
    expect(moveSwitch(input, 1, z(at))).toEqual({ ok: false, reason: 'outside', after: z('02:00'), before: z('02:20') });
    expect(input).toEqual(feedA());
  });

  test('F-07.41 moveSwitch one millisecond inside each limit is accepted', () => {
    expect(moveSwitch(frozen(feedA()), 1, z('02:00:00.001')).ok).toBe(true);
    expect(moveSwitch(frozen(feedA()), 1, z('02:19:59.999')).ok).toBe(true);
  });

  test.each([
    ['on the start of the feed', '02:00'],
    ['before it', '01:30'],
    ['on the end of the feed', '02:31'],
    ['after it', '03:00'],
  ])('F-07.41 addSwitch %s is outside, with the start and end of the feed', (_name, at) => {
    expect(addSwitch(frozen(feedA()), z(at))).toEqual({ ok: false, reason: 'outside', after: z('02:00'), before: z('02:31') });
  });

  test.each(['02:10', '02:20'])('F-07.41 addSwitch at the switch %sZ is on-switch', (at) => {
    expect(addSwitch(frozen(feedA()), z(at))).toEqual({ ok: false, reason: 'on-switch' });
  });

  test('F-07.41 addSwitch inside the break of B is in-break', () => {
    expect(addSwitch(frozen(feedB()), z('02:20'))).toEqual({ ok: false, reason: 'in-break' });
  });

  test.each(['02:10', '02:30'])('F-07.41 addSwitch on the edge of the break of B (%sZ) is refused and adds nothing', (at) => {
    // The design does not say which of the two reasons an edge of a break gets.
    const r = addSwitch(frozen(feedB()), z(at));
    expect(r.ok).toBe(false);
    expect(['on-switch', 'in-break']).toContain((r as { reason: string }).reason);
  });

  test('F-07.41 addSwitch is refused as too-many at 20 sides', () => {
    const input = frozen(manySides(20));
    expect(addSwitch(input, z('02:01'))).toEqual({ ok: false, reason: 'too-many' });
    expect(input).toEqual(manySides(20));
  });

  test('F-07.41 addSwitch at 19 sides makes the 20th', () => {
    const r = addSwitch(frozen(manySides(19)), z('02:01'));
    expect(r.ok).toBe(true);
    expect((r as { sides: BreastSegment[] }).sides).toHaveLength(20);
  });
});

describe('F-07.42 breaks and stored 0-second sides', () => {
  test('F-07.42 on B, moving side 2 changes only its start', () => {
    const input = frozen(feedB());
    expect(moveSwitch(input, 1, z('02:20'))).toEqual({
      ok: true,
      sides: [sd('left', z('02:00'), z('02:10')), sd('right', z('02:20'), z('02:40'))],
    });
    expect(input).toEqual(feedB());
  });

  test.each(['02:10', '02:05', '02:40', '02:45'])('F-07.42 on B, side 2 at %sZ is outside the limits 9:10 and 9:40', (at) => {
    expect(moveSwitch(frozen(feedB()), 1, z(at))).toEqual({ ok: false, reason: 'outside', after: z('02:10'), before: z('02:40') });
  });

  test('F-07.42 on B, one millisecond inside each limit is accepted and the first side still ends at 9:10', () => {
    for (const at of [z('02:10:00.001'), z('02:39:59.999')]) {
      const r = moveSwitch(frozen(feedB()), 1, at);
      expect(r.ok).toBe(true);
      expect((r as { sides: BreastSegment[] }).sides[0]).toEqual(sd('left', z('02:00'), z('02:10')));
    }
  });

  test('F-07.42 a break before a side stays when a later switch moves', () => {
    const list = frozen([sd('left', z('02:00'), z('02:10')), sd('right', z('02:30'), z('02:40')), sd('left', z('02:40'), z('02:50'))]);
    expect(moveSwitch(list, 2, z('02:45'))).toEqual({
      ok: true,
      sides: [sd('left', z('02:00'), z('02:10')), sd('right', z('02:30'), z('02:45')), sd('left', z('02:45'), z('02:50'))],
    });
  });

  test('F-07.42 a 0-second side that is already stored gives no issue when another side or switch changes', () => {
    const stored = frozen([sd('left', z('02:00'), z('02:10')), sd('right', z('02:10'), z('02:10')), sd('left', z('02:10'), z('02:20'))]);
    expect(checkSides(stored, stored, NOW)).toEqual([]);
    expect(checkSides(setSide(stored, 0, 'right'), stored, NOW)).toEqual([]);
    expect(checkSides(setStart(stored, z('01:55')), stored, NOW)).toEqual([]);
    expect(checkSides(setEnd(stored, z('02:25')), stored, NOW)).toEqual([]);
  });
});

describe('F-07.43 checkSides refuses what no edit may save', () => {
  test('F-07.43 A itself, and 20 sides, have no issue', () => {
    expect(checkSides(feedA(), feedA(), NOW)).toEqual([]);
    expect(checkSides(manySides(20), manySides(20), NOW)).toEqual([]);
  });

  test('F-07.43 a new 0-second first side (Start on the first switch) is start/after-first-switch', () => {
    const list = [sd('left', z('02:10'), z('02:10')), feedA()[1]!, feedA()[2]!];
    expect(checkSides(list, feedA(), NOW)).toEqual([{ field: 'start', code: 'after-first-switch' }]);
  });

  test('F-07.43 a new 0-second last side (End on the last switch) is end/after-last-switch', () => {
    const list = [feedA()[0]!, feedA()[1]!, sd('left', z('02:20'), z('02:20'))];
    expect(checkSides(list, feedA(), NOW)).toEqual([{ field: 'end', code: 'after-last-switch' }]);
  });

  test('F-07.43 a new 0-second inner side (a switch on its neighbour) is details.segments/zero-length', () => {
    const list = [sd('left', z('02:00'), z('02:10')), sd('right', z('02:10'), z('02:10')), sd('left', z('02:10'), z('02:31'))];
    expect(checkSides(list, feedA(), NOW)).toEqual([{ field: 'details.segments', code: 'zero-length' }]);
  });

  test('F-07.43 a stored 0-second side does not excuse a new one somewhere else', () => {
    const stored = [sd('left', z('02:00'), z('02:10')), sd('right', z('02:10'), z('02:10')), sd('left', z('02:10'), z('02:20')), sd('right', z('02:20'), z('02:30'))];
    // the new one is at 9:20 PM; only a side with the stored one's own start and end (9:10) is excused
    const list = [stored[0]!, stored[1]!, stored[2]!, sd('right', z('02:20'), z('02:20')), sd('left', z('02:20'), z('02:30'))];
    expect(checkSides(list, stored, NOW)).toEqual([{ field: 'details.segments', code: 'zero-length' }]);
  });

  test('F-07.43 0 sides and 21 sides are details.segments/count', () => {
    expect(checkSides([], feedA(), NOW)).toContainEqual({ field: 'details.segments', code: 'count' });
    expect(checkSides(manySides(21), manySides(20), NOW)).toContainEqual({ field: 'details.segments', code: 'count' });
  });

  test('F-07.43 an end up to 5 minutes ahead passes; 1 ms more is end/future', () => {
    // NOW = 15:00Z
    const list = (end: number) => [sd('left', z('14:00'), end)];
    expect(checkSides(list(z('15:05')), list(z('14:30')), NOW)).toEqual([]);
    expect(checkSides(list(z('15:05:00.001')), list(z('14:30')), NOW)).toEqual([{ field: 'end', code: 'future' }]);
  });

  test('F-07.43 a start more than 5 minutes ahead is start/future', () => {
    const list = [sd('left', z('15:06'), z('15:07'))];
    expect(checkSides(list, feedA(), NOW)).toContainEqual({ field: 'start', code: 'future' });
  });

  test('F-07.43 24 h from start to end passes; 1 ms more is end/too-long', () => {
    // 24 h before 14:30Z on 15 Jan is 14:30Z on 14 Jan
    const day = Date.parse('2027-01-14T14:30:00Z');
    expect(checkSides([sd('left', day, z('14:30'))], feedC(), NOW)).toEqual([]);
    expect(checkSides([sd('left', day - 1, z('14:30'))], feedC(), NOW)).toEqual([{ field: 'end', code: 'too-long' }]);
  });
});

describe('F-07.44 zones', () => {
  /** Started in Chicago, ended in New York. */
  const mixed = (): BreastSegment[] => [sd('left', z('02:00'), z('02:10'), CHI, CHI), sd('right', z('02:10'), z('02:20'), CHI, NY)];

  test('F-07.44 setSide, setStart and setEnd keep the start zone and the end zone', () => {
    const input = frozen(mixed());
    expect(setSide(input, 1, 'left')).toEqual([mixed()[0], { ...mixed()[1]!, side: 'left' }]);
    expect(setStart(input, z('01:55'))).toEqual([sd('left', z('01:55'), z('02:10'), CHI, CHI), mixed()[1]]);
    expect(setEnd(input, z('02:25'))).toEqual([mixed()[0], sd('right', z('02:10'), z('02:25'), CHI, NY)]);
    expect(input).toEqual(mixed());
  });

  test('F-07.44 a moved switch keeps the zone on each side of it, also when the two differ', () => {
    const input = frozen([sd('left', z('02:00'), z('02:10'), CHI, NY), sd('right', z('02:10'), z('02:20'), CHI, NY)]);
    expect(moveSwitch(input, 1, z('02:12'))).toEqual({
      ok: true,
      sides: [sd('left', z('02:00'), z('02:12'), CHI, NY), sd('right', z('02:12'), z('02:20'), CHI, NY)],
    });
  });

  test('F-07.44 an added switch takes the start zone of the side it splits; the new part keeps the old end zone', () => {
    expect(addSwitch(frozen(mixed()), z('02:15'))).toEqual({
      ok: true,
      sides: [mixed()[0], sd('right', z('02:10'), z('02:15'), CHI, CHI), sd('left', z('02:15'), z('02:20'), CHI, NY)],
    });
    expect(addSwitch(frozen([sd('left', z('02:00'), z('02:20'), NY, CHI)]), z('02:05'))).toEqual({
      ok: true,
      sides: [sd('left', z('02:00'), z('02:05'), NY, NY), sd('right', z('02:05'), z('02:20'), NY, CHI)],
    });
  });

  test('F-07.44 removing a touching switch takes the end and the end zone of the removed side', () => {
    expect(removeSwitch(frozen(mixed()), 1)).toEqual([sd('left', z('02:00'), z('02:20'), CHI, NY)]);
  });

  // L 12:50 AM EDT to 1:20 AM EST (06:20Z, the second 1:20 of the night), R to 2:10 AM EST.
  const autumn = (): BreastSegment[] => [sd('left', d('04:50'), d('06:20')), sd('right', d('06:20'), d('07:10'))];

  test('F-07.44 a switch in the repeated hour that nobody touched keeps its instant through every operation', () => {
    const input = frozen(autumn());
    expect(setSide(input, 0, 'right')).toEqual([{ ...autumn()[0]!, side: 'right' }, autumn()[1]]);
    expect(setStart(input, d('04:55'))).toEqual([sd('left', d('04:55'), d('06:20')), autumn()[1]]);
    expect(setEnd(input, d('07:00'))).toEqual([autumn()[0], sd('right', d('06:20'), d('07:00'))]);
    expect(addSwitch(input, d('05:30'))).toEqual({
      ok: true,
      sides: [sd('left', d('04:50'), d('05:30')), sd('right', d('05:30'), d('06:20')), sd('right', d('06:20'), d('07:10'))],
    });
    expect(addSwitch(input, d('06:40'))).toEqual({
      ok: true,
      sides: [sd('left', d('04:50'), d('06:20')), sd('right', d('06:20'), d('06:40')), sd('left', d('06:40'), d('07:10'))],
    });
    expect(input).toEqual(autumn());
  });
});

describe('F-07.48 removing a side never counts break time', () => {
  test('F-07.48 on B, removing side 2 leaves Left 9:00-9:10: 10 minutes of Left, none of Right, never 40', () => {
    const input = frozen(feedB());
    const out = removeSwitch(input, 1);
    expect(out).toEqual([sd('left', z('02:00'), z('02:10'))]);
    expect(input).toEqual(feedB());
  });

  test('F-07.48 a later side that touches the removed one does not move back: only the removed side goes', () => {
    const list = frozen([sd('left', z('02:00'), z('02:10')), sd('right', z('02:30'), z('02:40')), sd('left', z('02:40'), z('02:50'))]);
    expect(removeSwitch(list, 1)).toEqual([sd('left', z('02:00'), z('02:10')), sd('left', z('02:40'), z('02:50'))]);
    // the touching switch after the break joins the two sides it separates, and the break stays
    expect(removeSwitch(list, 2)).toEqual([sd('left', z('02:00'), z('02:10')), sd('right', z('02:30'), z('02:50'))]);
  });

  test('F-07.48 a feed with several breaks: each removal', () => {
    const [a, b, c, e] = breaks() as [BreastSegment, BreastSegment, BreastSegment, BreastSegment];
    expect(removeSwitch(frozen(breaks()), 1)).toEqual([a, c, e]);
    expect(removeSwitch(frozen(breaks()), 2)).toEqual([a, sd('right', z('02:10'), z('02:20')), e]);
    expect(removeSwitch(frozen(breaks()), 3)).toEqual([a, b, c]);
  });

  /** The time covered by any side, as merged intervals. */
  const covered = (sides: BreastSegment[]): [number, number][] => {
    const out: [number, number][] = [];
    for (const s of sides) {
      const last = out[out.length - 1];
      if (last && last[1] >= s.start) last[1] = Math.max(last[1], s.end!);
      else out.push([s.start, s.end!]);
    }
    return out;
  };
  const total = (sides: BreastSegment[]): number => sides.reduce((n: number, s: BreastSegment) => n + (s.end! - s.start), 0);
  const notEnlarged = (result: BreastSegment[], original: BreastSegment[]) => {
    const before = covered(original);
    for (const s of result) expect(before.some(([x, y]) => s.start >= x && s.end! <= y), `${s.start}-${s.end}`).toBe(true);
    expect(total(result)).toBeLessThanOrEqual(total(original));
  };

  test.each([
    ['A', feedA],
    ['B', feedB],
    ['several breaks', breaks],
  ])('F-07.48 setSide and removeSwitch never enlarge the time covered by the sides of %s', (_name, make) => {
    const original = make();
    for (let i = 0; i < original.length; i++) {
      for (const side of ['left', 'right'] as const) notEnlarged(setSide(frozen(make()), i, side), original);
    }
    for (let first = 1; first < original.length; first++) {
      let list: BreastSegment[] = removeSwitch(frozen(make()), first);
      notEnlarged(list, original);
      while (list.length > 1) {
        list = removeSwitch(frozen(list), list.length - 1);
        notEnlarged(list, original);
      }
    }
  });
});

describe('F-07.51 limits follow the edited Start and End', () => {
  test('F-07.51 setStart and setEnd never move a switch', () => {
    const input = frozen(feedA());
    expect(setStart(input, z('02:05'))).toEqual([sd('left', z('02:05'), z('02:10')), feedA()[1], feedA()[2]]);
    expect(setEnd(input, z('02:50'))).toEqual([feedA()[0], feedA()[1], sd('left', z('02:20'), z('02:50'))]);
    expect(input).toEqual(feedA());
  });

  test('F-07.51 with End moved to 9:50, a switch at 9:40 is accepted; before, it was outside', () => {
    expect(addSwitch(frozen(feedA()), z('02:40'))).toEqual({ ok: false, reason: 'outside', after: z('02:00'), before: z('02:31') });
    expect(addSwitch(frozen(setEnd(feedA(), z('02:50'))), z('02:40'))).toEqual({
      ok: true,
      sides: [feedA()[0], feedA()[1], sd('left', z('02:20'), z('02:40')), sd('right', z('02:40'), z('02:50'))],
    });
  });

  test('F-07.51 with Start moved to 9:05, a switch at 9:02 is refused, naming the new Start', () => {
    const edited = frozen(setStart(feedA(), z('02:05')));
    expect(addSwitch(edited, z('02:02'))).toEqual({ ok: false, reason: 'outside', after: z('02:05'), before: z('02:31') });
    expect(moveSwitch(edited, 1, z('02:02'))).toEqual({ ok: false, reason: 'outside', after: z('02:05'), before: z('02:20') });
  });

  test.each(['02:10', '02:15'])('F-07.51 a Start at %sZ, on or after the first switch, is start/after-first-switch', (at) => {
    expect(checkSides(setStart(feedA(), z(at)), feedA(), NOW)).toEqual([{ field: 'start', code: 'after-first-switch' }]);
  });

  test.each(['02:20', '02:15'])('F-07.51 an End at %sZ, on or before the last switch, is end/after-last-switch', (at) => {
    expect(checkSides(setEnd(feedA(), z(at)), feedA(), NOW)).toEqual([{ field: 'end', code: 'after-last-switch' }]);
  });

  test('F-07.51 a Start past the stored first switch is allowed after that switch has moved', () => {
    const moved = moveSwitch(feedA(), 1, z('02:15'));
    expect(moved.ok).toBe(true);
    const edited = setStart((moved as { sides: BreastSegment[] }).sides, z('02:12'));
    expect(edited).toEqual([sd('left', z('02:12'), z('02:15')), sd('right', z('02:15'), z('02:20')), feedA()[2]]);
    expect(checkSides(edited, feedA(), NOW)).toEqual([]);
  });
});

describe('F-07.55 sidesPatch sends no more than what changed', () => {
  const details = (segments: BreastSegment[]) => ({ details: { method: 'breast', segments } });

  test('F-07.55 an unchanged list, or a change that was undone, gives null', () => {
    expect(sidesPatch(feedA(), feedA())).toBeNull();
    expect(sidesPatch(exact(), exact())).toBeNull();
    expect(sidesPatch(feedA(), setSide(setSide(feedA(), 1, 'left'), 1, 'right'))).toBeNull();
  });

  test('F-07.55 only the first start gives start alone; only the last end gives end alone; both give both', () => {
    expect(sidesPatch(feedA(), setStart(feedA(), z('01:55')))).toEqual({ start: z('01:55') });
    expect(sidesPatch(feedA(), setEnd(feedA(), z('02:35')))).toEqual({ end: z('02:35') });
    expect(sidesPatch(feedA(), setEnd(setStart(feedA(), z('01:55')), z('02:35')))).toEqual({ start: z('01:55'), end: z('02:35') });
  });

  test('F-07.55 a one-side feed with a new start gives start alone', () => {
    expect(sidesPatch(feedC(), setStart(feedC(), z('01:45')))).toEqual({ start: z('01:45') });
  });

  test.each<[string, BreastSegment[]]>([
    ['a side changed', [sd('right', z('02:00'), z('02:10')), sd('right', z('02:10'), z('02:20')), sd('left', z('02:20'), z('02:31'))]],
    ['a switch moved', [sd('left', z('02:00'), z('02:12')), sd('right', z('02:12'), z('02:20')), sd('left', z('02:20'), z('02:31'))]],
    ['a switch added', [sd('left', z('02:00'), z('02:05')), sd('right', z('02:05'), z('02:10')), sd('right', z('02:10'), z('02:20')), sd('left', z('02:20'), z('02:31'))]],
    ['a switch removed, the end unchanged', [sd('left', z('02:00'), z('02:20')), sd('left', z('02:20'), z('02:31'))]],
    ['a side and the start changed', [sd('right', z('01:55'), z('02:10')), sd('right', z('02:10'), z('02:20')), sd('left', z('02:20'), z('02:31'))]],
    ['a switch and the end changed', [sd('left', z('02:00'), z('02:12')), sd('right', z('02:12'), z('02:20')), sd('left', z('02:20'), z('02:40'))]],
  ])('F-07.55 %s gives details alone with the whole list and its zones, no start or end', (_name, list) => {
    const patch = sidesPatch(feedA(), list);
    expect(patch).toEqual(details(list));
    expect(Object.keys(patch!)).toEqual(['details']);
  });

  test('F-07.55 removing the side after a break, which moves the end, gives details alone', () => {
    const patch = sidesPatch(feedB(), removeSwitch(feedB(), 1));
    expect(patch).toEqual(details([sd('left', z('02:00'), z('02:10'))]));
    expect(Object.keys(patch!)).toEqual(['details']);
  });
});

describe('F-07 moving the start of a feed with no length logged (#318)', () => {
  const empty = (side: 'left' | 'right', at: number) => sd(side, at, at);
  test.each([['later', z('02:30')], ['earlier', z('01:30')]])('F-07 %s: every side starts and ends at the new time', (_n, to) => {
    expect(setStart(frozen([empty('left', z('02:00'))]), to)).toEqual([empty('left', to)]);
    expect(setStart(frozen([empty('left', z('02:00')), empty('right', z('02:00'))]), to)).toEqual([empty('left', to), empty('right', to)]);
  });
  // Holds before the feature.
  test('F-07 a feed with a length keeps its end and its other sides', () => {
    const sides = [empty('left', z('02:00')), sd('right', z('02:00'), z('02:10'))];
    expect(setStart(frozen(sides), z('01:55'))).toEqual([sd('left', z('01:55'), z('02:00')), sd('right', z('02:00'), z('02:10'))]);
  });
});

describe('F-07 the rules of a moved feed with no length logged (#318)', () => {
  const empty = (side: 'left' | 'right', at: number) => sd(side, at, at);
  const stored = () => frozen([empty('left', z('02:00')), empty('right', z('02:00'))]);
  test('F-07 a moved copy of each stored side passes, also with a length entered after it', () => {
    expect(checkSides(setStart(stored(), z('02:30')), stored(), NOW)).toEqual([]);
    expect(checkSides(setEnd(setStart(stored(), z('02:30')), z('02:40')), stored(), NOW)).toEqual([]);
  });
  test('F-07 one side of no length more than is stored is refused', () => {
    expect(checkSides([...setStart(stored(), z('02:30')), empty('left', z('02:30'))], stored(), NOW)).not.toEqual([]);
  });
  test('F-07 a side of no length away from where the feed moved to is refused', () => {
    expect(checkSides([sd('left', z('02:30'), z('02:40')), empty('right', z('02:40'))], stored(), NOW)).not.toEqual([]);
  });
  test('F-07 a feed with a length gets no moved side of no length', () => {
    const withLength = frozen([empty('left', z('02:00')), sd('right', z('02:00'), z('02:10'))]);
    expect(checkSides([empty('left', z('01:55')), sd('right', z('01:55'), z('02:10'))], withLength, NOW)).not.toEqual([]);
  });
  test('F-07 a new Start names the end too, so an End typed back to the stored time counts', () => {
    const one = frozen([empty('left', z('02:00'))]);
    expect(sidesPatch(one, [sd('left', z('01:30'), z('02:00'))])).toEqual({ start: z('01:30'), end: z('02:00') });
    expect(sidesPatch(one, setStart(one, z('01:30')))).toEqual({ start: z('01:30'), end: z('01:30') });
  });
});
