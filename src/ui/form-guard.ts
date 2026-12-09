// Registry of open forms and their dirty state (design 10). The update client reads it.
import type { FormGuard } from '../sw/client';

export function createFormGuard(): FormGuard {
  let checks: Array<() => boolean> = [];
  return {
    register(isDirty) {
      checks = [...checks, isDirty];
      return () => void (checks = checks.filter((c) => c !== isDirty));
    },
    anyDirty: () => checks.some((c) => c()),
  };
}
