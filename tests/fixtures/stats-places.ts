// Made-up sleeps and place names for the settling and sleep-by-location tests (S-15, S-16; #292, piece 6b; design
// stats-and-charts.md 4.6 and 4.7), with their hand calculation. Used by unit tests and a browser spec.
// Now is Wed 30 December 2026, 12:00 in New York (EST). The 7 days are Thu 24 to Wed 30.
//
// NIGHTS (named after the morning)                         put-down  to put down (min)   whole night
//   24  Home  23 20:00-06:00                                  2          10                10 h
//   25  Home  24 20:00-01:00 and 25 02:00-06:00             3, 1       20, -               9 h (2 entries)
//   26  Blue  25 20:00-05:00                                  4          30                 9 h
//   27  Maple 26 19:00-06:00                                  5           -                11 h
//   28  Home  27 20:00-00:00, then Blue 28 01:00-06:00      2, 4        6, 15             left out: two places
//   29  Home  28 20:00-23:00                                  4          12                left out: partly logged
//   30  Home  29 21:00-07:00                                  -           8                10 h
// Per night: 2, 2 (3 and 1), 4 away, 5 away, 3 away (2 and 4), 4, none. Range: 25 / 8 = 3.125, 6 nights.
// Home: put-down (2+3+1+2+4)/5 = 2.4, 4 nights. To put down (10+20+6+12+8)/5 = 11.2, 5 nights.
//       Whole night (10+9+10)/3 = 9 h 40 min, 3 nights, 4 entries.
// Away: put-down (4+5+4)/3 = 4.33, 3 nights. To put down (30+15)/2 = 22.5, 2. Whole night (9+11)/2 = 10 h, 2.
// Blue Room: put-down 4, 2 nights; to put down 22.5, 2; whole night 9 h, 1.   Maple: 5, 1; none; 11 h, 1.
//
// NAPS
//   24  Home 09:00-10:00 (2, 10)     Home 13:00-13:40 (-, 20)
//   25  Blue 10:00-11:30 (4, 5)
//   26  Maple 12:00-12:30 (1, -)     Home 15:00-16:00 (4, -)
//   27  Blue 13:00-14:00 (3, 15)     Blue 13:30-14:30 (3, -)        one nap of 90 min
//   28  Home 10:00-11:00 (2, 2)      Blue 10:30-11:30 (5, -)        two places: no length
//   29  Home 12:00-12:00 (1, -)      no length
//   30  Home 11:30, still running (4, -)                            not ended: no length
// Per day: 2, 4, 2.5, 3, 3.5, 1, 4. Range: 29 / 10 = 2.9, 7 days.
// Home: put-down (2+4+2+1+4)/5 = 2.6, 5. To put down (10+20+2)/3 = 10.67, 3. Length (60+40+60)/3 = 53.33 min, 3.
// Away: put-down (4+1+3+3+5)/5 = 3.2, 5. To put down (5+15)/2 = 10, 2. Length (90+30+90)/3 = 70 min, 3.
// Blue Room: 15/4 = 3.75, 4 naps; 10 min, 2; 90 min, 2.   Maple: 1, 1; none; 30 min, 1.

export const BLUE = { placeId: 'bbbbbbb1-1111-4111-8111-111111111111', name: 'Blue Room' };
export const MAPLE = { placeId: 'bbbbbbb2-2222-4222-8222-222222222222', name: 'Maple Cottage' };
export const HOME = { placeId: 'home', name: 'Home' };
export type Where = { placeId: string | null; name: string };

export interface PlacedSleep {
  n: number;
  type: 'nap' | 'night';
  /** 'YYYY-MM-DD HH:MM', New York standard time. */
  start: string;
  end: string | null;
  rating: number | null;
  settle: number | null;
  place: Where;
}

const row = (n: number, type: 'nap' | 'night', start: string, end: string | null, rating: number | null, settle: number | null, place: Where): PlacedSleep => ({
  n,
  type,
  start: `2026-12-${start}`,
  end: end === null ? null : `2026-12-${end}`,
  rating,
  settle,
  place,
});

export const NIGHTS: PlacedSleep[] = [
  row(240, 'night', '23 20:00', '24 06:00', 2, 10, HOME),
  row(250, 'night', '24 20:00', '25 01:00', 3, 20, HOME),
  row(251, 'night', '25 02:00', '25 06:00', 1, null, HOME),
  row(260, 'night', '25 20:00', '26 05:00', 4, 30, BLUE),
  row(270, 'night', '26 19:00', '27 06:00', 5, null, MAPLE),
  row(280, 'night', '27 20:00', '28 00:00', 2, 6, HOME),
  row(281, 'night', '28 01:00', '28 06:00', 4, 15, BLUE),
  row(290, 'night', '28 20:00', '28 23:00', 4, 12, HOME),
  row(300, 'night', '29 21:00', '30 07:00', null, 8, HOME),
];

export const NAPS: PlacedSleep[] = [
  row(241, 'nap', '24 09:00', '24 10:00', 2, 10, HOME),
  row(242, 'nap', '24 13:00', '24 13:40', null, 20, HOME),
  row(252, 'nap', '25 10:00', '25 11:30', 4, 5, BLUE),
  row(261, 'nap', '26 12:00', '26 12:30', 1, null, MAPLE),
  row(262, 'nap', '26 15:00', '26 16:00', 4, null, HOME),
  row(271, 'nap', '27 13:00', '27 14:00', 3, 15, BLUE),
  row(272, 'nap', '27 13:30', '27 14:30', 3, null, BLUE),
  row(282, 'nap', '28 10:00', '28 11:00', 2, 2, HOME),
  row(283, 'nap', '28 10:30', '28 11:30', 5, null, BLUE),
  row(291, 'nap', '29 12:00', '29 12:00', 1, null, HOME),
  row(301, 'nap', '30 11:30', null, 4, null, HOME),
];
