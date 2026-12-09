// ADR 0004: fallback global IndexedDB for Node. Tests that need isolation pass
// their own `new IDBFactory()` to openDb instead.
import 'fake-indexeddb/auto';
