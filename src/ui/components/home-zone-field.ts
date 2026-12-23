// Settings > Home time zone (D-11, #133): the current zone with its time now, and a native list of zones.
// Saved on change. Nothing but the parent's choice writes it: the phone's own zone is only shown as a list entry
// when the runtime cannot list zones.
import type { IanaZone } from '../../domain/types';
import type { AppContext } from '../context';
import { h } from '../dom';
import { otherZones, ZONE_NOTE, zoneChoices, zoneNowText } from '../view/zone-vm';

export interface HomeZoneField {
  el: HTMLElement;
  dispose(): void;
}

export function createHomeZoneField(ctx: AppContext, o: { onChange(): void }): HomeZoneField {
  let stored: IanaZone | null = null;
  const now = h('p', { class: 'zone-now' });
  const select = h('select', { class: 'input', 'aria-label': 'Home time zone' });
  select.disabled = true; // until the stored value is read, as the units radios are (#56)
  const error = h('p', { class: 'field-error', role: 'alert' });
  error.hidden = true;
  const usGroup = h('optgroup', { label: 'United States' });
  const otherGroup = h('optgroup', { label: 'Other time zones' });
  select.append(usGroup, otherGroup);
  const list = typeof Intl.supportedValuesOf === 'function' ? () => Intl.supportedValuesOf('timeZone') : undefined;
  const others = otherZones(list, ctx.zone());

  const paintNow = () => {
    if (stored === null) return;
    const text = zoneNowText(stored, ctx.now());
    if (now.textContent !== text) now.textContent = text;
  };
  const show = (zone: IanaZone) => {
    if (![...select.options].some((x) => x.value === zone)) {
      const choices = zoneChoices(zone, others);
      const fill = (group: HTMLElement, options: ReadonlyArray<{ zone: IanaZone; name: string }>) =>
        group.replaceChildren(...options.map((z) => h('option', { value: z.zone }, z.name)));
      fill(usGroup, choices.us);
      fill(otherGroup, choices.other);
    }
    stored = zone;
    select.value = zone;
    select.disabled = false;
    paintNow();
  };

  const stopWatch = ctx.live.watch(
    () => ctx.settings.getHomeZone(),
    (zone) => {
      if (stored !== null && zone !== stored) o.onChange();
      show(zone);
    },
    () => {
      error.textContent = "Couldn't load the time zone.";
      error.hidden = false;
    },
  );
  const stopTick = ctx.ticker.onTick(paintNow);

  select.addEventListener('change', () => {
    const zone = select.value;
    void (async () => {
      try {
        await ctx.settings.setHomeZone(zone);
        error.hidden = true;
      } catch {
        error.textContent = "Couldn't save. Try again.";
        error.hidden = false;
        // Show what is stored, not what was tapped.
        const kept = await ctx.settings.getHomeZone().catch(() => stored);
        if (kept !== null) show(kept);
      }
    })();
  });

  return {
    el: h(
      'section',
      { 'aria-labelledby': 'zone-h', class: 'data-section' },
      h('h2', { id: 'zone-h' }, 'Home time zone'),
      now,
      select,
      h('p', { class: 'muted' }, ZONE_NOTE),
      error,
    ),
    dispose() {
      stopWatch();
      stopTick();
    },
  };
}
