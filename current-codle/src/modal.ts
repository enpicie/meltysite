// The game's modals (How to play, the character grid): a native <dialog> opened with showModal(),
// so the browser holds the focus inside it, shuts it on Escape and makes the page behind inert.

/**
 * Wires a modal: `opener` shows `dialog`, after `beforeOpen` if there is one. The dialog also
 * shuts on its Close button (`.modal-close`) and on a click outside its box.
 */
export function modal(opener: HTMLButtonElement, dialog: HTMLDialogElement, beforeOpen?: () => void): void {
  opener.addEventListener('click', () => {
    beforeOpen?.();
    dialog.showModal();
  });
  dialog.querySelector<HTMLButtonElement>('.modal-close')!.addEventListener('click', () => dialog.close());
  // A click on the dialog element itself (not its content) is a click on the backdrop.
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) dialog.close();
  });
}
