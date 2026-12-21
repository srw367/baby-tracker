// Validation constants and defaults (design 5.1, 2.5).

export const EARLIEST_TIME_MS = Date.UTC(2020, 0, 1); // catches seconds-vs-ms and zero bugs
/** Fixed upper bound for every stored time, in every validation mode (2100-01-01). Date and Intl cannot handle
 *  values near +-8.64e15 ms, so a clock-independent bound keeps such a value from reaching them (design 5.5). */
export const LATEST_TIME_MS = Date.UTC(2100, 0, 1);
export const FUTURE_TOLERANCE_MS = 5 * 60_000; // user input may be at most 5 min ahead
export const MAX_INTERVAL_MS = 24 * 3_600_000; // longest allowed interval
export const COMMENT_MAX = 1000;
export const PLACE_NAME_MAX = 80;
export const BOTTLE_MIN = { oz: 0.5, ml: 5 } as const; // smallest bottle (matches the form)
export const BOTTLE_MAX = { oz: 32, ml: 1000 } as const; // typo guard
export const FOOD_NAME_MAX = PLACE_NAME_MAX; // solids food name (#33)
export const SOLIDS_VOLUME_MIN = { oz: 0.1, ml: 3 } as const; // inclusive; sized for spoon portions
export const SOLIDS_VOLUME_MAX = { oz: 16, ml: 500 } as const; // inclusive; typo guard
export const SCALE_MIN = 1; // solids liking and amount scale
export const SCALE_MAX = 5;
export const RECENT_FOODS_MAX = 8; // chips on the solids form
export const RECENT_FOODS_SCAN = 200; // most solids records read for the chips
export const SETTLE_MAX_MINUTES = 240; // typo guard
export const SEGMENTS_MAX = 20; // breast-feed side segments; typo guard

/** Parent display names (F-09) follow the place-name limit. */
export const PARENT_NAME_MAX = PLACE_NAME_MAX;

/** Home zone used until the parents change it (D-11). */
export const DEFAULT_HOME_ZONE = 'America/New_York';

/** Most entries one catch-up save may write (F-22, ADR 0044): a typo guard and a size guard. */
export const BATCH_MAX = 50;
