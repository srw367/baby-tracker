// Registry of open forms and their dirty state (design 4.7). The update client, the router and the reload rule read it.
import type { FormGuard } from '../sw/client';

interface Reg {
  isDirty: () => boolean;
  confirmLeave?: (proceed: () => void) => void;
  unsaved: () => boolean;
}

// A predicate that throws counts as true: better a question too many than typed text lost (#153).
const holds = (predicate: () => boolean): boolean => {
  try {
    return predicate();
  } catch {
    return true;
  }
};

export function createFormGuard(): FormGuard {
  let regs: Reg[] = [];
  return {
    register(isDirty, confirmLeave, unsaved = isDirty) {
      const reg: Reg = { isDirty, confirmLeave, unsaved };
      regs = [...regs, reg];
      return () => void (regs = regs.filter((r) => r !== reg));
    },
    anyDirty: () => regs.some((r) => holds(r.isDirty)),
    anyUnsaved: () => regs.some((r) => holds(r.unsaved)),
    guardLeave(proceed) {
      const dirty = regs.find((r) => r.confirmLeave && holds(r.isDirty));
      if (!dirty) return true;
      dirty.confirmLeave!(proceed);
      return false;
    },
  };
}
