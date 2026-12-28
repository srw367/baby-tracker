// Builds the release or the test build (#193) into a chosen folder, with the same config files the npm scripts use.
// Used by the Vitest build proof and by the trial's update spec. Run from the repo root.
import { build, mergeConfig } from 'vite';
import releaseConfig from '../../vite.config';
import { swConfig } from '../../vite.sw.config';
import { trialConfig } from '../../vite.trial.config';

export async function buildApp(kind: 'release' | 'trial', outDir: string, version?: string): Promise<void> {
  const env = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production'; // the test runners set another one, which would change the output
  try {
    const app = kind === 'trial' ? trialConfig(outDir) : mergeConfig(releaseConfig, { build: { outDir, emptyOutDir: true } });
    const over = version ? { define: { __APP_VERSION__: JSON.stringify(version) } } : {};
    await build({ ...mergeConfig(app, over), configFile: false, logLevel: 'error' });
    await build({ ...swConfig(outDir), configFile: false, logLevel: 'error' });
  } finally {
    process.env.NODE_ENV = env;
  }
}
