import fs from 'fs';
const p='app.ts';
let s=fs.readFileSync(p,'utf8');
const crlf=s.includes('\r\n'); s=s.replace(/\r\n/g,'\n');
const rep=(a,b)=>{ if(!s.includes(a)) throw new Error('missing '+a); s=s.replace(a,b); };
rep(`      go: (r) => {
        location.hash = formatRoute(r);
      },`,`      go: (r) => {
        location.hash = formatRoute(r);
      },
      finish: (r) => {
        const target = formatRoute(r);
        finishing = true; // the dirty-form guard must not fire on a finished form
        if (stack.get(index - 1) === target) {
          history.back(); // the entry before the form is the return route: as if the form was never pushed
          return;
        }
        history.replaceState({ bt: index }, '', target); // no hashchange from replaceState: run it by hand
        stack.set(index, target);
        onHashChange(true);
      },`);
rep(`  let restoring = false;
`,`  let restoring = false;
  let finishing = false;
  // Our own model of the history stack (#99): history.state carries the entry's index; stack maps index -> hash.
  const stack = new Map<number, string>();
  let index = typeof (history.state as { bt?: unknown } | null)?.bt === 'number' ? (history.state as { bt: number }).bt : 0;
  history.replaceState({ bt: index }, '');
  stack.set(index, location.hash || '#/');
`);
rep(`  const onHashChange = () => {
    if (restoring) {
      restoring = false;
      return;
    }
    const target = location.hash;
    if (`,`  const onHashChange = (replaced = false) => {
    if (!replaced) {
      const bt = (history.state as { bt?: unknown } | null)?.bt;
      if (typeof bt === 'number') index = bt; // Back or Forward
      else {
        index += 1; // a push
        for (const k of [...stack.keys()]) if (k >= index) stack.delete(k);
        history.replaceState({ bt: index }, '');
      }
      stack.set(index, location.hash || '#/');
    }
    const done = finishing;
    finishing = false;
    if (restoring) {
      restoring = false;
      return;
    }
    const target = location.hash;
    if (!done && `);
rep(`window.addEventListener('hashchange', onHashChange);`,`window.addEventListener('hashchange', () => onHashChange());`);
rep(`window.removeEventListener('hashchange', onHashChange);`,`window.removeEventListener('hashchange', hashListener);`);
rep(`window.addEventListener('hashchange', () => onHashChange());`,`const hashListener = () => onHashChange();
  window.addEventListener('hashchange', hashListener);`);
fs.writeFileSync(p,crlf?s.replace(/\n/g,'\r\n'):s);
