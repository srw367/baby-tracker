// Test tools of the TEST app (scripts/trial): the TEST mark, made-up data and the timing of an update (N-07.25, .26, .45).
// Copied into a staged copy of the app by build.mjs; never part of the real app. No network call.
import Dexie from 'dexie';
import { BUILD } from './build-info';
import { makeTestData, SIZES, TEST_DB_NAME, V3_STORES } from './seed';
import './trial.css';

const JOB = 'bt-test:job'; // session storage: only the tab that was asked does the filling
const PUT = 'bt-test:put'; // local storage from here on
const RESULT = 'bt-test:result';
const STARTS = 'bt-test:starts';

export interface Result {
  seconds: number;
  gapSeconds: number;
  starts: number;
  leftApp: boolean;
}

const read = <T>(key: string): T | null => {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') as T | null;
  } catch {
    return null;
  }
};
const write = (key: string, value: unknown) => localStorage.setItem(key, JSON.stringify(value));
const number = (n: number) => n.toLocaleString('en-US');

function el<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', cls = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.textContent = text;
  if (cls) node.className = cls;
  return node;
}
function button(text: string, onTap: () => void): HTMLButtonElement {
  const b = el('button', text);
  b.type = 'button';
  b.addEventListener('click', onTap);
  return b;
}

// ------------------------------------------------------------------ timing of an update

let began = 0;
let last = 0;
let gap = 0;
let upgrading = false;
let blocked = false;
let leftApp = false;
let measuredHere = false; // only the tab that ran the update shows the result by itself

const tick = () => {
  const now = performance.now();
  gap = Math.max(gap, now - last);
  last = now;
};
const onHidden = () => {
  if (document.visibilityState === 'hidden') leftApp = true;
};

export function trialStep<S extends string>(inner: (step: S) => void): (step: S) => void {
  return (step) => {
    try {
      if (step === 'open') {
        began = last = performance.now();
        gap = 0;
      } else if (step === 'blocked') blocked = true;
      else if (step === 'upgrade') {
        // Time spent waiting for another tab is not part of the update.
        if (blocked) began = last = performance.now();
        else tick();
        upgrading = true;
        write(STARTS, (read<number>(STARTS) ?? 0) + 1);
        document.addEventListener('visibilitychange', onHidden);
      } else if (step === 'check' && upgrading) {
        tick();
        upgrading = false;
        document.removeEventListener('visibilitychange', onHidden);
        write(RESULT, {
          seconds: (last - began) / 1000,
          gapSeconds: gap / 1000,
          starts: read<number>(STARTS) ?? 1,
          leftApp,
        } satisfies Result);
        localStorage.removeItem(STARTS);
        measuredHere = true;
      }
    } catch {
      // Only the measurement is lost.
    }
    inner(step);
  };
}

export function trialProgress(inner: (done: number) => void): (done: number) => void {
  return (done) => {
    if (upgrading) tick();
    inner(done);
  };
}

// ------------------------------------------------------------------ what is stored

interface Found {
  version: number;
  records: number;
  inNewFormat: number;
}

/** Reads the TEST database as it is, without upgrading or creating it. */
function countRecords(): Promise<Found | null> {
  return new Promise((resolve) => {
    const req = indexedDB.open(TEST_DB_NAME);
    req.onupgradeneeded = () => req.transaction!.abort();
    req.onerror = (e) => {
      e.preventDefault();
      resolve(null);
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => db.close();
      const version = Math.floor(db.version / 10);
      const found: Found = { version, records: 0, inNewFormat: 0 };
      const tables = ['entries', 'places', 'sharedSettings'].filter((t) => db.objectStoreNames.contains(t));
      if (tables.length === 0) {
        db.close();
        resolve(null);
        return;
      }
      const tx = db.transaction(tables, 'readonly');
      for (const table of tables) {
        tx.objectStore(table).openCursor().onsuccess = (e) => {
          const cursor = (e.target as IDBRequest<IDBCursorWithValue | null>).result;
          if (!cursor) return;
          found.records++;
          if ((cursor.value as { schemaVersion?: unknown }).schemaVersion === version) found.inNewFormat++;
          cursor.continue();
        };
      }
      tx.oncomplete = () => {
        db.close();
        resolve(found);
      };
      tx.onabort = () => {
        db.close();
        resolve(null);
      };
    };
  });
}

// ------------------------------------------------------------------ made-up data

/** Replaces everything in the TEST app with `size` made-up records in the OLD format, then reloads. */
async function fill(size: number): Promise<void> {
  const root = document.getElementById('app')!;
  const main = el('main', '', 'error-screen');
  const status = el('p', 'Getting ready…');
  status.setAttribute('role', 'status');
  main.append(el('h1', 'Making made-up data'), status, el('p', 'Keep the app open.'));
  root.replaceChildren(main);
  root.dataset.state = 'filling';
  try {
    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.deleteDatabase(TEST_DB_NAME);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
      req.onblocked = () => {
        status.textContent = 'Close every other TEST tab and window, then wait.';
      };
    });
    localStorage.removeItem(PUT);
    localStorage.removeItem(RESULT);
    localStorage.removeItem(STARTS);
    const data = makeTestData(size, Date.now(), () => crypto.randomUUID());
    const db = new Dexie(TEST_DB_NAME);
    db.version(3).stores(V3_STORES);
    await db.open();
    await db.transaction('rw', ['entries', 'places', 'sharedSettings', 'deviceMeta'], async () => {
      await db.table('deviceMeta').put({ key: 'deviceId', value: data.deviceId });
      await db.table('places').bulkPut(data.places);
      await db.table('sharedSettings').bulkPut(data.sharedSettings);
      for (let i = 0; i < data.entries.length; i += 500) {
        await db.table('entries').bulkPut(data.entries.slice(i, i + 500));
        status.textContent = `${number(Math.min(i + 500, data.entries.length))} of ${number(data.entries.length)} entries`;
      }
    });
    db.close();
    write(PUT, size);
    sessionStorage.removeItem(JOB);
    history.replaceState(null, '', '#/');
    location.reload();
  } catch {
    sessionStorage.removeItem(JOB);
    status.textContent = 'That did not work. Close the app, open it and try again.';
  }
}

// ------------------------------------------------------------------ the test tools panel

let showNotice: (() => void) | undefined;
let panel: HTMLElement | undefined;

function resultLines(result: Result): string[] {
  const seconds = (s: number) => `${s.toFixed(1)} seconds`;
  return [
    `The update took ${seconds(result.seconds)}.`,
    `The longest wait without the count moving was ${seconds(result.gapSeconds)}.`,
    result.starts > 1 ? `It had to start ${result.starts} times before it finished.` : 'It finished the first time it started.',
    result.leftApp ? 'The app was put in the background or the screen locked during the update.' : 'The app stayed on screen during the update.',
  ];
}

function openPanel(): void {
  panel?.remove();
  const box = (panel = el('div', '', 'bt-trial-panel'));
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-label', 'Test tools');
  box.append(button('Close', () => box.remove()), el('h2', 'Test tools'));
  box.append(el('p', `This is the TEST app, ${BUILD.name} version. Everything in it is made up.`));

  const result = read<Result>(RESULT);
  if (result) {
    const section = el('section');
    section.append(el('h3', 'Last update'), ...resultLines(result).map((line) => el('p', line)));
    box.append(section);
  }
  const stored = el('p', 'Counting records…');
  stored.setAttribute('role', 'status');
  box.append(stored);
  void countRecords().then((found) => {
    if (!found) {
      stored.textContent = 'No records yet.';
      return;
    }
    const put = read<number>(PUT);
    const lines = [`Records here now: ${number(found.records)}.`];
    if (put) lines.push(found.records >= put ? `All ${number(put)} made-up records are there.` : `MISSING: ${number(put)} were put in.`);
    lines.push(found.inNewFormat === found.records ? 'All are in the same, current format.' : `PROBLEM: ${number(found.records - found.inNewFormat)} are in another format.`);
    stored.textContent = lines.join(' ');
  });

  box.append(el('h3', BUILD.schema === 3 ? 'Fill with made-up data' : 'Do the update again'));
  const confirm = el('section');
  for (const size of SIZES) {
    const label = `${BUILD.schema === 3 ? 'Fill with' : 'Redo with'} ${number(size)} records`;
    box.append(
      button(label, () => {
        const yes = button('Yes, replace the made-up data', () => {
          sessionStorage.setItem(JOB, String(size));
          location.reload();
        });
        confirm.replaceChildren(el('p', `${label}? Everything in the TEST app is replaced.`), yes);
        yes.scrollIntoView({ block: 'nearest' });
      }),
    );
  }
  box.append(confirm);

  if (showNotice) {
    box.append(
      el('h3', 'Reload notice check'),
      button('Show the reload notice in 15 seconds', () => {
        box.remove();
        setTimeout(() => showNotice?.(), 15_000);
      }),
    );
  }
  document.body.append(box);
}

/** Called by the app once it is on screen. */
export function trialReady(notice: () => void): void {
  showNotice = notice;
  if (measuredHere) openPanel();
}

export function startTrial(boot: () => void): void {
  document.querySelector('.bt-trial-mark')?.append(button('Test tools', openPanel));
  const job = Number(sessionStorage.getItem(JOB));
  if ((SIZES as readonly number[]).includes(job)) void fill(job);
  else boot();
}
