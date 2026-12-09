// One 1 s ticker that runs only while the page is visible.
import type { UtcMs } from '../domain/types';

export function createTicker(now: () => UtcMs = () => Date.now()): { onTick(cb: (now: UtcMs) => void): () => void } {
  let cbs: Array<(n: UtcMs) => void> = [];
  let timer: ReturnType<typeof setInterval> | undefined;
  const run = () => {
    const n = now();
    cbs.forEach((c) => c(n));
  };
  const sync = () => {
    const want = cbs.length > 0 && document.visibilityState === 'visible';
    if (want && timer === undefined) {
      run();
      timer = setInterval(run, 1000);
    } else if (!want && timer !== undefined) {
      clearInterval(timer);
      timer = undefined;
    }
  };
  document.addEventListener('visibilitychange', sync);
  return {
    onTick(cb) {
      cbs = [...cbs, cb];
      sync();
      return () => {
        cbs = cbs.filter((c) => c !== cb);
        sync();
      };
    },
  };
}
