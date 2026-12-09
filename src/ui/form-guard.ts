// Registry of open forms and their dirty state (design 4.7). The update client and the router read it.
import type { FormGuard } from '../sw/client';

interface Reg {
  isDirty: () => boolean;
  confirmLeave?: (proceed: () => void) => void;
}

export function createFormGuard(): FormGuard {
  let regs: Reg[] = [];
  return {
    register(isDirty, confirmLeave) {
      const reg: Reg = { isDirty, confirmLeave };
      regs = [...regs, reg];
      return () => void (regs = regs.filter((r) => r !== reg));
    },
    anyDirty: () => regs.some((r) => r.isDirty()),
    guardLeave(proceed) {
      const dirty = regs.find((r) => r.isDirty() && r.confirmLeave);
      if (!dirty) return true;
      dirty.confirmLeave!(proceed);
      return false;
    },
  };
}
