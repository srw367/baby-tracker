# 0057. Run the CI browser tests in Playwright's container image

- Date: 2026-12-23
- Status: rejected
- Requirements: none (build tooling, #180)

## Context

Each `e2e` job runs `playwright install --with-deps`, which downloads system packages from a mirror. It normally takes
about 35 seconds, but has taken 9 to 20 minutes.

## Options

1. Playwright's image (`mcr.microsoft.com/playwright`), pinned by digest: no apt and no browser download.
2. Cache browsers and packages: Playwright advises against caching browsers, and says system packages cannot be cached.
3. Keep today's install and add a time limit.

## Decision

Option 3, with a limit of 30 minutes. A slow day has reached 23; the slowest install seen plus the slowest tests would
be about 28. A job that is stopped blocks the publish until it is run again.

Option 1 was tried in PR #183 (runs 51479126406 and 51479132854): all four jobs were green in both, with the same test
counts as `main` (419, 543, 270, 379). "Initialize containers" took 21 to 33 s, against 32 to 35 s for the install step
in `main` run 51475909213. That is no clear gain on a normal day, against a 1 GB image, a second download source, the
Docker socket in the job and a font mount from the runner. How the image pull behaves on a slow day is unknown.

## Consequences

- A slow mirror still holds up the `e2e` jobs.
- Look again if slow mirror days keep coming back.
- Next time, watch the fonts: the image has no DejaVu, so `system-ui` and `sans-serif` resolve to WenQuanYi Zen Hei, a
  Chinese font (seen when the image was run locally), and the tests depend on text layout. The trial mounted the runner's
  `/usr/share/fonts/truetype/dejavu` read-only and checked the default with `fc-match`.
