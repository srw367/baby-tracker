const pressable = (e: Event): boolean => (e.target as Element).closest('button, .check-row') !== null;

/**
 * A press on a button or check row inside `el` leaves the focused box alone, and the box is left inside the click: a message
 * that comes or goes on blur would otherwise move the button between press and release and lose the tap (#126, #128).
 * A click anywhere else (a box, its label, plain text) is left to the browser, so a tapped box keeps the focus.
 * A time box's own AM/PM leaves the box focused too: the tap reads the typed text with the tapped half (#57).
 */
export function holdPress(el: HTMLElement): void {
  el.addEventListener('mousedown', (e) => {
    if (pressable(e)) e.preventDefault();
  });
  el.addEventListener(
    'click',
    (e) => {
      if (!pressable(e)) return;
      const box = document.activeElement;
      const ampm = (e.target as Element).closest('.row-ampm');
      if (ampm?.parentElement?.contains(box)) return;
      // A check row's own checkbox is never left: the row is its label.
      if (box instanceof HTMLTextAreaElement || (box instanceof HTMLInputElement && box.type !== 'checkbox')) box.blur();
    },
    { capture: true },
  );
}
