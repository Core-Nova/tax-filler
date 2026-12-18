const TRIES = 40;
const EVERY_MS = 50;

type Field = { focus: () => void };

function fieldOf(): Field | null {
  const el = document.querySelector('[data-testid="comment-input"]');
  if (!el) return null;
  const input = el.matches('input, textarea') ? el : el.querySelector('input, textarea');
  return (input ?? el) as unknown as Field;
}

function attempt(left: number, timer: { id?: ReturnType<typeof setTimeout> }): void {
  const field = fieldOf();
  if (field) field.focus();
  else if (left > 0) timer.id = setTimeout(attempt.bind(null, left - 1, timer), EVERY_MS);
}

/**
 * Focuses the comment field of the open record sheet, waiting for the tab and the thread to load (about two seconds at
 * most). A record without a thread has no field: nothing happens. Returns what cancels the wait; no-op without a DOM.
 */
export function focusComment(): () => void {
  const timer: { id?: ReturnType<typeof setTimeout> } = {};
  if (typeof document !== 'undefined') attempt(TRIES, timer);
  return () => clearTimeout(timer.id);
}
