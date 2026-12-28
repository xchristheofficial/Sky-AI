// Older system WebKit versions can render a <dialog> without implementing
// showModal. Don't let a click on one of those dialogs unmount the whole app.
export function showDialog(dialog: HTMLDialogElement | null) {
  if (!dialog || dialog.hasAttribute('open')) return;
  if (typeof dialog.showModal === 'function' && typeof dialog.close === 'function') {
    dialog.showModal();
    return;
  }
  const previous = document.activeElement;
  dialog.classList.add('dialog-fallback');
  dialog.setAttribute('open', '');
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  const dismiss = (e: Event) => {
    if (e instanceof KeyboardEvent ? e.key !== 'Escape' : dialog.contains(e.target as Node)) return;
    e.preventDefault();
    e.stopPropagation();
    if (dialog.dispatchEvent(new Event('cancel', { cancelable: true }))) dialog.close();
  };
  document.addEventListener('keydown', dismiss, true);
  document.addEventListener('click', dismiss, true);
  dialog.close = () => {
    document.removeEventListener('keydown', dismiss, true);
    document.removeEventListener('click', dismiss, true);
    dialog.removeAttribute('open');
    dialog.dispatchEvent(new Event('close'));
    if (previous instanceof HTMLElement) previous.focus();
  };
  dialog.querySelector<HTMLElement>('button, input, textarea')?.focus();
}
