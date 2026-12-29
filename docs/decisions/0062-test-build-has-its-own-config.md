# 0062. The test build has its own config, not a flag in the app

- Date: 2026-12-28
- Status: accepted
- Requirements: N-07, D-07

## Context

Both parents will try a storage upgrade on their phones with made-up data beside
the real app (#193). The test copy must never be mistaken for the real one, must
use the real storage and update path, and must not change the release.

## Options

1. A flag in the app (`define` or an environment variable read in `src/`): simple
   to read, but the release source carries test-only branches, and a wrong
   environment could publish a marked or half-marked build.
2. A second Vite config that extends the release one and adds the marks to its
   output: nothing in `src/` or the release config knows about it. The marks
   depend on a few exact strings in `index.html` and `file-names.ts`.

## Decision

Option 2. `vite.trial.config.ts` adds the plugin in `trial/marks.ts` and writes to
`dist-trial/`. `vite.sw.config.ts` exports its config as a function of the output
folder so the test build's worker is the release worker. Each string the plugin
replaces must occur exactly once, or the build fails.

## Consequences

- The release build is unchanged byte for byte, and CI publishes `dist/` only.
- A change to the title, the home-screen name, the `#app` tag, the icon colours
  or the backup file name template can stop the test build; the Vitest build test
  shows it.
- A new kind of file name outside that template would not be marked by itself.
- The test build's manifest id differs, but it shares the base path, database
  name and cache names, so it must not be served from the same origin as the real
  app.

2026-12-28 (#216): the release refuses to import a file whose name starts with
`TEST-`. It takes such a file only if its own backups are named that way, so the
test build's rewrite of the name template also switches the refusal off. No new
mark, and the two scripts still differ only in that string.
