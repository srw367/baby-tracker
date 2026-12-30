// Builds dist-home once, before any worker starts.
import { execSync } from 'node:child_process';

export default function build() {
  execSync('npm run build:home', { stdio: 'inherit' });
}
