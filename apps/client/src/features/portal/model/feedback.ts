import type { PortalFeedback } from './types';

/** The one-tap scale (AF43): five taps, 1 poor to 5 excellent; stars would hide the number the firm's report averages. */
export const SCORES = [1, 2, 3, 4, 5] as const;

/** The copy key of the question: a filed job, or a reply of the firm. */
export const titleKey = (feedback: PortalFeedback): string =>
  feedback.kind === 'job' ? 'portal.feedback.title.job' : 'portal.feedback.title.message';

/** Whether the contact can still change the answer: rated, and the 7 days not over at [now]. */
export function canChange(feedback: PortalFeedback, now: number): boolean {
  if (feedback.score === undefined) return true;
  const until = feedback.changeableUntil ? Date.parse(feedback.changeableUntil) : Number.NaN;
  return Number.isNaN(until) || now <= until;
}

/** The card shows the pending request first, else the latest answer while it can still be changed; null when there is neither. */
export function shownFeedback(
  prompt: { pending: PortalFeedback | null; recent: PortalFeedback | null } | undefined,
  now: number,
): PortalFeedback | null {
  if (!prompt) return null;
  if (prompt.pending) return prompt.pending;
  return prompt.recent && canChange(prompt.recent, now) ? prompt.recent : null;
}
