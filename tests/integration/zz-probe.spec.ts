// TEMPORARY CI diagnostic for #101; removed again before the branch is reviewed.
import { test, devices } from '@playwright/test';
import { fixClock, group, main, ofKind, open, saveBtn, toast } from './support';
test.use({ ...devices['iPhone 13'], timezoneId: 'America/New_York' });
for (let k = 0; k < 900; k++)
  test(`probe ${k}`, async ({ page, context, baseURL }) => {
    await fixClock(context);
    await page.addInitScript(() => {
      const w = window as unknown as { L: string[] };
      w.L = [];
      const log = (s: string) => w.L.push(`${Math.round(performance.now())} ${s}`);
      for (const t of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'focusin', 'focusout', 'scroll', 'pointercancel'])
        document.addEventListener(t, (e) => {
          const el = e.target as HTMLElement;
          const m = e as MouseEvent;
          log(`${t} ${el.nodeName}:${(el.textContent ?? '').slice(0, 10)} ${m.clientX ?? ''},${m.clientY ?? ''} sy=${Math.round(scrollY)}`);
        }, true);
      window.addEventListener('hashchange', () => log('hash ' + location.hash));
      window.addEventListener('unhandledrejection', (e) => log('rej ' + String(e.reason)));
      new MutationObserver((ms) => {
        for (const x of ms) {
          const el = x.target as HTMLElement;
          if (el.nodeName === 'NAV' || (el.className ?? '') === 'toast' || (el.className ?? '').includes?.('error')) log(`hidden ${el.nodeName}.${el.className}=${el.hidden}`);
        }
      }).observe(document, { subtree: true, attributes: true, attributeFilter: ['hidden'] });
    });
    await open(page, baseURL, '#/log/solids');
    await main(page).getByRole('textbox', { name: /food/i }).fill('Food');
    await group(page, /like/i).getByRole('button', { name: '4', exact: true }).click();
    await group(page, /eat/i).getByRole('button', { name: '3', exact: true }).click();
    await group(page, /mixed with/i).getByRole('button', { name: ['Formula', 'Other', 'Breast milk'][k % 3]!, exact: true }).click();
    await saveBtn(page).click();
    const ok = await toast(page).waitFor({ timeout: 5000 }).then(() => true, () => false);
    if (!ok || k < 2) {
      const L = await page.evaluate(() => (window as unknown as { L: string[] }).L);
      const g = await page.evaluate(() => [...document.querySelectorAll('main button, nav')].filter((b) => b.nodeName === 'NAV' || b.textContent === 'Save').map((b) => JSON.stringify(b.getBoundingClientRect())).join() + ` ih=${innerHeight} ${location.hash}`);
      console.log(ok ? 'SAMPLE' : 'PROBEMISS', k, g, '\n' + L.join('\n'), '\nstored', (await ofKind(page, 'solids')).length, '\n' + (await page.locator('body').innerText()).replace(/\n/g, ' | '));
      if (!ok) throw new Error('miss');
    }
  });
