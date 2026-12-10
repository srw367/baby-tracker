import type { Issue } from '../domain/validate';

/** The write was refused because the data breaks a validation rule. Nothing was written. */
export class ValidationError extends Error {
  readonly issues: Issue[];
  constructor(issues: Issue[]) {
    super(`Validation failed: ${issues.map((i) => `${i.field} (${i.code})`).join(', ')}`);
    this.name = 'ValidationError';
    this.issues = issues;
  }
}

export class NotFoundError extends Error {
  constructor(what: string) {
    super(`Not found: ${what}`);
    // Not 'NotFoundError': Dexie maps that name to its own error and would wrap ours.
    this.name = 'RecordNotFoundError';
  }
}

/** The action does not fit the record's current state (e.g. stopping a stopped timer). */
export class ConflictError extends Error {
  /** Set only for 'start-changed': a compare-and-set start write found a different stored start (#35). */
  readonly reason?: 'start-changed';
  constructor(message: string, reason?: 'start-changed') {
    super(message);
    this.name = 'ConflictError';
    if (reason !== undefined) this.reason = reason;
  }
}
