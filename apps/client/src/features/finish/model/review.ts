import type { Review, ReviewWarning } from '../../../api/finishTypes';

/** Warnings the person must tick before preparing. */
export function ackRequired(review: Pick<Review, 'warnings'>): ReviewWarning[] {
  return review.warnings.filter((w) => w.ackRequired);
}

export function allAcknowledged(
  review: Pick<Review, 'warnings'>,
  ticked: readonly string[],
): boolean {
  return ackRequired(review).every((w) => ticked.includes(w.code));
}

/** The prepare button is on only when the server says so and every required warning is ticked. */
export function canSubmit(review: Review, ticked: readonly string[]): boolean {
  return review.canPrepare && allAcknowledged(review, ticked);
}

/** Adds or removes one code from the ticked list. */
export function toggleTicked(ticked: readonly string[], code: string): string[] {
  return ticked.includes(code) ? ticked.filter((c) => c !== code) : [...ticked, code];
}
