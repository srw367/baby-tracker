import { test, expect, devices, type Page } from '@playwright/test';

// CI-only (decision 41: browsers are not installed on the dev machine). iPhone 13 profile (decision 56).
// Runs against `vite preview` of the production build, see playwright.config.ts.
test.use({ ...devices['iPhone 13'] });

const lum = (rgb: string) => {
  const [r, g, b] = (rgb.match(/[\d.]+/g) ?? ['0', '0', '0']).slice(0, 3).map((v) => {
    const c = Number(v) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

async function controlled(page: Page) {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  // First activation claims the page; wait for a controller.
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
}

test('N-04.8 offline reload works after the first load', async ({ page, context, baseURL }) => {
  await page.goto(baseURL ?? '/');
  await controlled(page);
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('#app[data-state="ready"]')).toBeVisible();
  await expect(page.getByRole('button', { name: /feed|sleep|diaper/i })).toHaveCount(3);
});

test('N-04.9 offline reload: every precached URL is cached and no request fails', async ({ page, context, baseURL }) => {
  await page.goto(baseURL ?? '/');
  await controlled(page);
  await context.setOffline(true);
  const failed: string[] = [];
  // The browser's own offline update check of sw.js is expected to fail; it is not an app request.
  page.on('requestfailed', (r) => void (new URL(r.url()).pathname === '/baby-tracker/sw.js' || failed.push(r.url())));
  await page.reload();
  await expect(page.locator('#app[data-state="ready"]')).toBeVisible();
  const missing = await page.evaluate(async () => {
    const name = (await caches.keys()).find((k) => k.startsWith('baby-tracker-shell-'));
    if (!name) return ['no cache'];
    const cache = await caches.open(name);
    const keys = (await cache.keys()).map((r) => r.url);
    return ['index.html', 'manifest.webmanifest'].filter((u) => !keys.some((k) => k.endsWith(u)));
  });
  expect(missing).toEqual([]);
  expect(failed).toEqual([]);
});

test('N-04.10 first usable screen appears within 1,000 ms of navigation start, online and offline', async ({ page, context, baseURL }) => {
  const usable = () =>
    page.evaluate(() => {
      const m = performance.getEntriesByName('bt:usable')[0];
      return m ? m.startTime : -1;
    });
  await page.goto(baseURL ?? '/');
  await controlled(page);
  await expect(page.locator('#app[data-state="ready"]')).toBeVisible();
  for (let i = 0; i < 3; i++) {
    await page.reload();
    await expect(page.locator('#app[data-state="ready"]')).toBeVisible();
    const t = await usable();
    expect(t).toBeGreaterThan(0);
    expect(t).toBeLessThanOrEqual(1000);
  }
  await context.setOffline(true);
  for (let i = 0; i < 3; i++) {
    await page.reload();
    await expect(page.locator('#app[data-state="ready"]')).toBeVisible();
    expect(await usable()).toBeLessThanOrEqual(1000);
  }
});

test('N-04.11 first activation does not reload the page', async ({ page, baseURL }) => {
  await page.addInitScript(() => {
    (window as unknown as { __loads: number }).__loads = ((window as unknown as { __loads?: number }).__loads ?? 0) + 1;
    sessionStorage.setItem('loads', String(Number(sessionStorage.getItem('loads') ?? '0') + 1));
  });
  await page.goto(baseURL ?? '/');
  await controlled(page);
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => sessionStorage.getItem('loads'))).toBe('1');
});

test('N-02.3 dark mode follows prefers-color-scheme: black page, no bright text or fills', async ({ page, baseURL }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto(baseURL ?? '/');
  await expect(page.locator('#app[data-state="ready"]')).toBeVisible();
  const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(lum(bg)).toBe(0);
  const bad = await page.evaluate(() => {
    const out: string[] = [];
    for (const el of Array.from(document.body.querySelectorAll('*'))) {
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none') continue;
      out.push(`${el.tagName}|${cs.color}|${cs.backgroundColor}`);
    }
    return out;
  });
  for (const row of bad) {
    const [tag, color, bgc] = row.split('|') as [string, string, string];
    expect(lum(color), `${tag} text ${color}`).toBeLessThanOrEqual(0.4);
    if (!/rgba\(.*,\s*0\)$/.test(bgc)) expect(lum(bgc), `${tag} background ${bgc}`).toBeLessThanOrEqual(0.012);
  }
});

test('N-02.4 light mode uses the light background', async ({ page, baseURL }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto(baseURL ?? '/');
  const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(lum(bg)).toBeGreaterThan(0.5);
});

test('N-02.5 switching the phone colour scheme while open changes the background without a reload', async ({ page, baseURL }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto(baseURL ?? '/');
  await page.evaluate(() => ((window as unknown as { __marker: number }).__marker = 1));
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(0, 0, 0)');
  expect(await page.evaluate(() => (window as unknown as { __marker?: number }).__marker)).toBe(1);
});

test('N-02.6 index.html has color-scheme and light and dark theme-color metas', async ({ page, baseURL }) => {
  await page.goto(baseURL ?? '/');
  expect(await page.locator('meta[name="color-scheme"]').getAttribute('content')).toBe('light dark');
  const media = await page.locator('meta[name="theme-color"]').evaluateAll((els) => els.map((e) => e.getAttribute('media') ?? ''));
  expect(media.some((m) => m.includes('light'))).toBe(true);
  expect(media.some((m) => m.includes('dark'))).toBe(true);
});

test('P-02.1 the manifest is linked and valid', async ({ page, baseURL, request }) => {
  await page.goto(baseURL ?? '/');
  const href = await page.locator('link[rel="manifest"]').getAttribute('href');
  expect(href).toBeTruthy();
  expect(href!.startsWith('/baby-tracker/')).toBe(true);
  const res = await request.get(new URL(href!, page.url()).toString());
  expect(res.status()).toBe(200);
  expect(res.headers()['content-type']).toMatch(/json|manifest/);
  const m = await res.json();
  expect(m).toMatchObject({ display: 'standalone', start_url: './', scope: './', id: './' });
  expect(m.icons.map((i: { sizes: string; purpose: string }) => `${i.sizes}/${i.purpose}`).sort()).toEqual(['192x192/any', '512x512/any', '512x512/maskable']);
});

test('P-02.2 every manifest icon and the apple-touch-icon is a PNG of the declared size', async ({ page, baseURL, request }) => {
  await page.goto(baseURL ?? '/');
  const mhref = (await page.locator('link[rel="manifest"]').getAttribute('href'))!;
  const murl = new URL(mhref, page.url());
  const m = await (await request.get(murl.toString())).json();
  const targets: Array<{ url: string; size: number }> = m.icons.map((i: { src: string; sizes: string }) => ({
    url: new URL(i.src, murl).toString(),
    size: Number(i.sizes.split('x')[0]),
  }));
  const touch = (await page.locator('link[rel="apple-touch-icon"]').getAttribute('href'))!;
  targets.push({ url: new URL(touch, page.url()).toString(), size: 180 });
  for (const t of targets) {
    const r = await request.get(t.url);
    expect(r.status(), t.url).toBe(200);
    expect(r.headers()['content-type']).toBe('image/png');
    const b = await r.body();
    expect(b.readUInt32BE(16)).toBe(t.size);
    expect(b.readUInt32BE(20)).toBe(t.size);
  }
});

test('P-09.S7 the built index.html carries a CSP as the first head child', async ({ page, baseURL }) => {
  const res = await page.request.get(baseURL ?? '/');
  const html = await res.text();
  const head = /<head[^>]*>\s*(?:<meta charset[^>]*>\s*)?(<meta http-equiv="Content-Security-Policy"[^>]*>)/i.exec(html);
  expect(head?.[1]).toMatch(/default-src 'self'/);
});

test('P-09.S8 no CSP violation and only same-origin requests across a session (routes, offline, reload)', async ({ page, context, baseURL }) => {
  const origin = new URL(baseURL ?? 'http://localhost:4173').origin;
  const urls: string[] = [];
  page.on('request', (r) => urls.push(r.url()));
  await page.addInitScript(() => {
    (window as unknown as { __csp: string[] }).__csp = [];
    document.addEventListener('securitypolicyviolation', (e) => (window as unknown as { __csp: string[] }).__csp.push(e.violatedDirective));
  });
  await page.goto(baseURL ?? '/');
  await controlled(page);
  for (const h of ['#/timeline', '#/settings', '#/log/diaper', '#/']) {
    await page.evaluate((x) => (location.hash = x), h);
    await page.waitForTimeout(100);
  }
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('#app[data-state="ready"]')).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __csp: string[] }).__csp)).toEqual([]);
  const external = urls.filter((u) => !u.startsWith('data:') && !u.startsWith('blob:') && new URL(u).origin !== origin);
  expect(external).toEqual([]);
});

test('N-04.12 with IndexedDB unavailable the error screen shows no-indexeddb and a Try again button', async ({ page, baseURL }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'indexedDB', { value: undefined, configurable: true });
  });
  await page.goto(baseURL ?? '/');
  const app = page.locator('#app[data-state="error"]');
  await expect(app).toBeVisible();
  await expect(app).toContainText('no-indexeddb');
  const retry = page.getByRole('button', { name: /try again/i });
  await expect(retry).toBeVisible();
  expect((await retry.boundingBox())!.height).toBeGreaterThanOrEqual(60);
  await expect(app).not.toContainText(/\bat .*:\d+/);
});

// F-04.U4 / F-04.U5. A waiting worker is simulated by serving sw.js with an appended comment
// (same length class, different bytes) and calling registration.update(). CI only (decision 41).
async function installAndSimulateUpdate(page: Page, context: import('@playwright/test').BrowserContext, baseURL: string) {
  await page.goto(baseURL);
  await controlled(page);
  await expect(page.locator('#app[data-state="ready"]')).toBeVisible();
  await context.route('**/sw.js', async (route) => {
    const res = await route.fetch();
    await route.fulfill({ response: res, body: (await res.text()) + '\n// bt-test-update\n' });
  });
  await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready;
    await reg.update();
  });
  await page.waitForFunction(async () => !!(await navigator.serviceWorker.getRegistration())?.waiting);
}

test('F-04.U5 the update banner shows on Home when a worker is waiting and never on an entry form', async ({ page, context, baseURL }) => {
  await installAndSimulateUpdate(page, context, baseURL ?? '/');
  const banner = page.locator('.banner');
  await expect(banner).toBeVisible();
  await page.evaluate(() => (location.hash = '#/log/diaper'));
  await expect(banner).toBeHidden();
  for (const kind of ['feed', 'sleep']) {
    await page.evaluate((k) => (location.hash = `#/log/${k}`), kind);
    await expect(banner).toBeHidden();
  }
  await page.evaluate(() => (location.hash = '#/'));
  await expect(banner).toBeVisible();
});

test('F-04.U4 a running sleep timer survives an applied update with the same start', async ({ page, context, baseURL }) => {
  await page.goto(baseURL ?? '/');
  await controlled(page);
  await expect(page.locator('#app[data-state="ready"]')).toBeVisible();
  const start = Date.now() - 5 * 60_000;
  const id = await page.evaluate(async (startMs) => {
    const id = crypto.randomUUID();
    const open = indexedDB.open('baby-tracker');
    const db: IDBDatabase = await new Promise((res, rej) => {
      open.onsuccess = () => res(open.result);
      open.onerror = () => rej(open.error);
    });
    const tx = db.transaction('entries', 'readwrite');
    tx.objectStore('entries').put({
      id, kind: 'sleep', schemaVersion: 1, createdBy: crypto.randomUUID(), createdAt: startMs, updatedAt: startMs,
      rev: null, deleted: 0, start: startMs, startZone: 'America/New_York', end: null, endZone: null, running: 1,
      location: { placeId: 'home', name: 'Home' }, comment: '', details: { type: 'nap', rating: null, settleMinutes: null },
    });
    await new Promise<void>((res, rej) => {
      tx.oncomplete = () => res();
      tx.onerror = () => rej(tx.error);
    });
    db.close();
    return id;
  }, start);
  await page.reload();
  const timer = page.locator('a.timer');
  await expect(timer).toHaveCount(1);
  await expect(timer).toHaveAttribute('href', new RegExp(id));

  await installAndSimulateUpdate(page, context, baseURL ?? '/');
  await page.locator('.banner').getByRole('button', { name: /reload/i }).click();
  await expect(page.locator('#app[data-state="ready"]')).toBeVisible();
  await expect(timer).toHaveCount(1);
  await expect(timer).toHaveAttribute('href', new RegExp(id));
  const stored = await page.evaluate(async (eid) => {
    const open = indexedDB.open('baby-tracker');
    const db: IDBDatabase = await new Promise((res) => (open.onsuccess = () => res(open.result)));
    const r = db.transaction('entries').objectStore('entries').get(eid);
    const e = await new Promise<{ start: number; running: number }>((res) => (r.onsuccess = () => res(r.result)));
    db.close();
    return e;
  }, id);
  expect(stored.start).toBe(start);
  expect(stored.running).toBe(1);
  expect(await timer.locator('.elapsed').textContent()).toMatch(/^(?:[5-9]|[1-5]\d):\d\d$/);
});
