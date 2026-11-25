// Small DOM helpers shared by the view modules.

export function el<T extends HTMLElement>(id: string): T {
  const e = document.getElementById(id);
  if (!e) throw new Error(`#${id} missing from index.html`);
  return e as T;
}

/**
 * Toolbar buttons don't take focus on a mouse click, so Space and the other shortcuts keep
 * working after one is clicked. Keyboard users can still Tab to them.
 */
export function keepFocus(b: HTMLElement): void {
  b.addEventListener('mousedown', (e) => e.preventDefault());
}
