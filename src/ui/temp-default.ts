// Clearing the temporary default with an Undo toast (design 3.6). Shared by the shell banner and Settings.
import type { LocationRef } from '../domain/types';
import type { AppContext } from './context';

export async function clearTempDefault(ctx: Pick<AppContext, 'settings' | 'toast'>, previous: LocationRef): Promise<void> {
  try {
    await ctx.settings.setTempLocation(null);
  } catch {
    ctx.toast.show({ parts: ["Couldn't clear the default. Try again."] });
    return;
  }
  ctx.toast.show({
    parts: ['New entries go to Home again'],
    action: {
      label: 'Undo',
      run: () => {
        void ctx.settings.setTempLocation(previous).catch(() => {});
      },
    },
  });
}
