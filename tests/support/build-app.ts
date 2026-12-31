// Builds the release, the test build (#193) or the old copy (#275) into a chosen folder, with the same config files the npm scripts use.
// Used by the Vitest build proof and by the trial's update spec. Run from the repo root.
import { build, mergeConfig, type UserConfig, type UserConfigExport } from 'vite';
import releaseConfig from '../../vite.config';
import { swConfig } from '../../vite.sw.config';
import { trialConfig } from '../../vite.trial.config';

// Loaded only when asked for, so a fault in the old copy's config cannot stop the release and trial builds.
async function oldConfig(outDir: string): Promise<UserConfig> {
  const config = (await import('../../vite.old.config.ts')).default as UserConfigExport;
  const own = await (typeof config === 'function' ? config({ command: 'build', mode: 'production' }) : config);
  return mergeConfig(own, { build: { outDir, emptyOutDir: true } });
}

export async function buildApp(kind: 'release' | 'trial' | 'old', outDir: string, version?: string): Promise<void> {
  const env = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production'; // the test runners set another one, which would change the output
  try {
    const app =
      kind === 'trial' ? trialConfig(outDir)
      : kind === 'old' ? await oldConfig(outDir)
      : mergeConfig(releaseConfig, { build: { outDir, emptyOutDir: true } });
    const over = version ? { define: { __APP_VERSION__: JSON.stringify(version) } } : {};
    await build({ ...mergeConfig(app, over), configFile: false, logLevel: 'error' });
    await build({ ...swConfig(outDir), configFile: false, logLevel: 'error' });
  } finally {
    process.env.NODE_ENV = env;
  }
}
