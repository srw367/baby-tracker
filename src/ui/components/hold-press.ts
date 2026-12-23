/**
 * A press on a button inside `el` leaves the focused box alone, and the box is left inside the click: a message that comes
 * or goes on blur would otherwise move the button between press and release and lose the tap (#126, #128).
 */
export function holdPress(el: HTMLElement): void {
  el.addEventListener('mousedown', (e) => {
    if ((e.target as Element).closest('button, .check-row')) e.preventDefault();
  });
  el.addEventListener(
    'click',
    () => {
      const box = document.activeElement;
      if (box instanceof HTMLTextAreaElement || (box instanceof HTMLInputElement && box.type !== 'checkbox')) box.blur();
    },
    { capture: true },
  );
}
