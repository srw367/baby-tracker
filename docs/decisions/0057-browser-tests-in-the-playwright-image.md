# 0057. Run the CI browser tests in Playwright's container image

- Date: 2026-12-23
- Status: proposed
- Requirements: none (build tooling, #180); P-09 for pinning

## Context

Each of the four `e2e` jobs ran `playwright install --with-deps`, which downloads system packages from a mirror. It
normally takes about 35 seconds, but has taken 9 and 15 minutes.

## Options

1. Playwright's image (`mcr.microsoft.com/playwright`), pinned by digest: no apt and no browser download. Costs a pull
   of about 1 GB per job, a line to update with every Playwright upgrade, and different fonts.
2. Cache browsers and packages: Playwright advises against caching browsers, and says system packages cannot be cached.
3. A time limit and one retry on the install step: smallest change, but the download stays.

## Decision

Option 1. It is the only one that removes the download. The `resolute` image matches `ubuntu-latest` (26.04). The image
lacks DejaVu, so text would be laid out in WenQuanYi Zen Hei; the runner's DejaVu folder is mounted read-only, and a
step fails if it is not the default font. The jobs also get a 20 minute limit.

## Consequences

- A Playwright upgrade must change the image tag and digest too (README, Deploy).
- The jobs now depend on `mcr.microsoft.com` to pull the image.
- The DejaVu fonts still come from the runner image, which is not pinned, as before.
