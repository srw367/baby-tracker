// Issue -> plain sentence (design 4.6). App text only, never user text. #6 extends the table.
import type { Issue } from '../../domain/validate';

const TEXT: Record<string, string> = {
  'name/duplicate': 'You already have a place with that name.',
  'name/length': 'Place names are 1 to 80 characters.',
  'name/no-visible': 'Type a place name.',
  'name/not-normalized': "This text has characters the app can't store.",
  'location/length': 'Place names are 1 to 80 characters.',
  'location/no-visible': 'Type a place name.',
  'location/not-normalized': "This text has characters the app can't store.",
  'comment/too-long': 'Comments are up to 1,000 characters.',
  'comment/not-normalized': "This text has characters the app can't store.",
};

export const TEMP_DEFAULT_TEXT = 'This place is the default for new entries. Clear the default first.';

export function issueText(issue: Issue): string {
  return TEXT[`${issue.field}/${issue.code}`] ?? 'Please check this field.';
}
