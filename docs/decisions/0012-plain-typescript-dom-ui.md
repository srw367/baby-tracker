# 0012. Build the Phase 1 UI in plain TypeScript and the DOM, with hash routing

- Date: 2026-12-09
- Status: accepted by the PM on 2026-12-09, pending PO review
- Requirements: N-01, N-03, N-04, N-08, P-01, P-09

## Context

Phase 1 needs about seven screens (home, diaper, feed, sleep, timeline,
settings, export/import) plus the boot error screen. Phase 3 adds more entry
forms; Phase 4 adds charts (Chart.js, bundled). The requirements allow "Svelte
or plain JS". Constraints:

- N-04: usable screen in under 2 s from a cold, offline open on the iPhone. Less
  JavaScript to parse means a faster open.
- N-08 and CLAUDE.md: few, plain dependencies.
- P-01/P-09: every byte is bundled; a smaller dependency tree means less to scan.
- Testing: Vitest runs in Node (ADR 0004, no DOM library installed);
  Playwright with WebKit and an iPhone profile covers the real DOM.
- Dexie `liveQuery` already gives live updates of repository reads (design
  data-model §1), so the UI needs no store library.
- GitHub Pages has no fallback for unknown paths, so deep links like
  `/baby-tracker/timeline` would 404 without extra work.

## Options

1. Svelte 5: pleasant components, compiled. Adds `svelte` and
   `@sveltejs/vite-plugin-svelte` (with a transitive tree), a second syntax to
   learn and review, and a small runtime. Component tests need a DOM library
   (jsdom or happy-dom) and `@testing-library/svelte`.
2. Preact (+ htm or JSX): about 4–5 kB, familiar model. One or two runtime
   dependencies; JSX needs build configuration; component tests again need a
   DOM library.
3. Lit: web components, about 6 kB. Shadow DOM makes one global dark theme
   and the Playwright checks on computed colours more awkward.
4. Alpine or petite-vue: tiny, but they evaluate expressions with
   `new Function`, which needs `'unsafe-eval'` and breaks the CSP of ADR 0018.
   Rejected.
5. Plain TypeScript and the DOM, with a ~100-line in-house helper (`h()` to
   build elements, `watch()` over `liveQuery`, a hash router). No runtime
   dependency besides Dexie; nothing new to install. More hand-written code
   per screen, and we own the update pattern.

Routing sub-choice: (a) hash routes `#/timeline/2026-12-09`; (b) History API
paths plus a copied `404.html` on Pages and a navigation rule in the service
worker. (a) needs no server or Pages trick and every navigation is the same
`index.html`, which also keeps the service worker simple (ADR 0013).

## Decision

Option 5 with hash routing (a).

To keep plain DOM code manageable and testable:

- Each screen is a function `(root, ctx, params) => unmount`. Pure
  view-model functions (data in, strings and flags out) hold all formatting
  and logic and are unit-tested in Vitest without a DOM. Render functions stay
  thin and are covered by Playwright.
- Text is set with `textContent` only. `innerHTML`, `outerHTML`,
  `insertAdjacentHTML`, `document.write`, `eval` and `new Function` are banned
  in `src/` (source-scan test). Comments are user text, so this is also the
  XSS rule.
- Only `src/ui/live.ts` imports Dexie in the UI (the data-model §1 rule).

## Consequences

- Smallest bundle and dependency tree: Dexie is the only runtime library.
- No DOM library in Vitest; DOM behaviour is tested in Playwright, so the
  view-model split must be kept honest in code review.
- Phase 3 forms mean more hand-written code; shared form helpers
  (`src/ui/components/`) are the mitigation. Revisit at the start of Phase 4 if
  screens become hard to maintain; switching then means rewriting render
  functions only, not view models or repositories.
- URLs inside the app are `index.html#/…`; the manifest `start_url` is `./`.
