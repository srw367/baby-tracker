// Clearing the temporary default with an Undo toast (design 3.6, ADR 0022). Shared by the shell banner and Settings.
import type { LocationRef } from '../domain/types';
import type { AppContext } from './context';

type Ctx = Pick<AppContext, 'settings' | 'toast'>;

async function undoClear(ctx: Ctx, previous: LocationRef): Promise<void> {
  try {
    // The place may have been removed since Clear; then Home stays the default.
    if (previous.placeId !== null) {
      const places = await ctx.settings.listPlaces();
      if (!places.some((p) => p.id === previous.placeId)) {
        ctx.toast.show({ parts: ['That place was removed. New entries stay at Home.'] });
        return;
      }
    }
    await ctx.settings.setTempLocation(previous);
  } catch {
    ctx.toast.show({ parts: ["Couldn't restore the default. Try again."] });
  }
}

export async function clearTempDefault(ctx: Ctx, previous: LocationRef): Promise<void> {
  try {
    await ctx.settings.setTempLocation(null);
  } catch {
    ctx.toast.show({ parts: ["Couldn't clear the default. Try again."] });
    return;
  }
  ctx.toast.show({
    parts: ['New entries go to Home again'],
    action: { label: 'Undo', run: () => undoClear(ctx, previous) },
  });
}
