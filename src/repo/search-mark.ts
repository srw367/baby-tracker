// D-12 (same-event.md 3): has a full search run on this phone since this feature came, and since the last import?
// In localStorage, not in the database: opening the app writes no row. Named after the database, since the origin is
// shared. A phone that refuses localStorage searches at each opening of Home.
const key = (dbName: string) => `${dbName}:full-search`;

export function searched(dbName: string): boolean {
  try {
    return localStorage.getItem(key(dbName)) === '1';
  } catch {
    return false;
  }
}

export function markSearched(dbName: string, done: boolean): void {
  try {
    if (done) localStorage.setItem(key(dbName), '1');
    else localStorage.removeItem(key(dbName));
  } catch {
    // see above
  }
}
