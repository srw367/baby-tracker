# 0018. A Content-Security-Policy meta tag blocks any request to another origin

- Date: 2026-12-09
- Status: accepted (PO deferred to the PM, decision 83)
- Requirements: P-01, P-09

## Context

P-09 is guarded today by a source scan, the bundle scan
(`scripts/check-bundle.mjs`, with the exact-match allow-list of decision 50)
and a Playwright test that every request goes to the local origin. These are
checks at build and test time. Nothing stops a request at run time if one ever
slipped in (for example through a future library). GitHub Pages cannot send
response headers, so a CSP header is not possible in Phase 1; a `<meta
http-equiv="Content-Security-Policy">` tag is (all directives we need work in
a meta tag; `frame-ancestors` and reporting do not).

## Options

1. No CSP: rely on the build and test checks only.
2. A strict CSP meta tag in the production `index.html`, injected by a tiny
   build-only Vite plugin (Vite's dev server injects inline styles that a
   strict policy would block, so dev pages stay without it).
3. (2) plus `report-uri`: impossible without sending reports somewhere, which
   P-09 forbids. Rejected.

## Decision

Option 2, as the first element of `<head>`:

```
default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self';
font-src 'none'; connect-src 'self'; manifest-src 'self'; worker-src 'self';
object-src 'none'; base-uri 'none'; form-action 'none'
```

Consequences for code: no inline scripts or `<style>` elements, no `style=""`
attributes in markup (setting `el.style.x` from code is allowed), no `eval` or
`new Function`, no `data:` images (set Vite `build.assetsInlineLimit` to 0).

## Consequences

- The browser itself refuses any request to another origin, including from a
  library: a runtime backstop for P-01/P-09.
- `connect-src 'self'` already fits Phase 2, where the Pi serves both the app
  and the sync API from one origin.
- A Playwright test listens for `securitypolicyviolation` events during a
  session and expects none, so the app's own code stays compliant.
- The service worker is not covered by the page's CSP (it would need a
  header); its rules are in ADR 0013 and the source scan.

## Amendment (2026-12-09, #20, decisions 87–88)

- The CSP meta now lives in the source `index.html`, right after
  `<meta charset>` (charset must come first). A serve-only Vite plugin
  (`apply: 'serve'`) strips it for the dev server; production builds keep it
  untouched. Test P-09.S7 checks the built file.
- `connect-src` is now `'none'` for Phase 1: the page makes no requests at all;
  the service worker's own `fetch` is unaffected. Phase 2 changes it back to
  `'self'` when the Pi serves the sync API (this needs its own decision).
- Trusted Types (`require-trusted-types-for 'script'`) was tried and left out:
  WebKit enforces it and 8 of 18 e2e tests failed (likely the plain-string
  service worker URL). Follow-up in #21.
