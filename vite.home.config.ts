// The home build (sync-and-server.md section 1): the same commit as the Pages build, plus the sync code. The home server
// serves it. vite.config.ts, the Pages build, stays the default and has no sync code. Stub: not built yet.
import type { UserConfig } from 'vite';

export function homeConfig(_outDir: string): UserConfig {
  throw new Error('not implemented');
}

export default (): UserConfig => homeConfig('dist-home');
