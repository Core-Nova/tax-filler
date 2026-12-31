/** The lines the firm still has to say something about: single pieces of work without an amount. */
export function unsettled(
  lines: readonly { index: number; basis: string; payable: unknown }[],
): number[] {
  return lines.filter((l) => l.basis === 'by_work' && !l.payable).map((l) => l.index);
}

const PERCENT = /^\d{1,3}(\.\d{1,2})?$/;

/** The lines to send, or null while one has no percentage from 0 to 100 (a comma is read as a point). */
export function settlementLines(
  open: readonly number[],
  typed: Readonly<Record<number, string>>,
): { index: number; performedPercent: string }[] | null {
  const lines = open.map((index) => ({
    index,
    performedPercent: (typed[index] ?? '').trim().replace(',', '.'),
  }));
  const valid = lines.every(
    (l) => PERCENT.test(l.performedPercent) && Number(l.performedPercent) <= 100,
  );
  return valid ? lines : null;
}
