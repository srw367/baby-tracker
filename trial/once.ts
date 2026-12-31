/** Replaces the one occurrence of `find`; a source that has moved on fails the `build` rather than losing a mark. */
export function once(build: string, text: string, find: string, put: string): string {
  const parts = text.split(find);
  if (parts.length !== 2) throw new Error(`${build}: expected one "${find}", found ${parts.length - 1}`);
  return parts.join(put);
}
