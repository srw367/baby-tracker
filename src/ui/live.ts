// The only UI file that imports dexie: re-runs a query when the data it reads changes.
import { liveQuery } from 'dexie';

export function watch<T>(q: () => Promise<T>, onValue: (v: T) => void, onError: (e: unknown) => void): () => void {
  const sub = liveQuery(q).subscribe({ next: onValue, error: onError });
  return () => sub.unsubscribe();
}
