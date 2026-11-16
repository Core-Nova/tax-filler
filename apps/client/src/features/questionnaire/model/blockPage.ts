/**
 * Pure helpers for the desktop block page (contract "Block pages (desktop)"): which width uses
 * it, when the page is complete, which questions are new, where Back goes. No React, no I/O.
 */
import type { AnswerValue, BlockPage, Step } from '../../../interview/types';
import { breakpoints } from '../../../theme/tokens';

/** The block page is for desktop widths only; phones and tablets keep one question per screen. */
export function isDesktopWidth(width: number): boolean {
  return width >= breakpoints.desktop;
}

/** Whether the interview shows a block per page: a desktop width and the flag on. */
export function usesBlockPage(width: number, flagOn: boolean): boolean {
  return flagOn && isDesktopWidth(width);
}

/** An answer counts as given when it is a non-empty value. */
export function hasValue(value: AnswerValue | undefined | null): boolean {
  if (value === undefined || value === null) return false;
  if (Array.isArray(value)) return value.length > 0;
  return String(value).trim() !== '';
}

/** Keys of the page's questions that have no stored value yet, in page order. */
export function unansweredKeys(page: BlockPage): string[] {
  return page.questions.filter((q) => !hasValue(page.values[q.key])).map((q) => q.key);
}

/** The Next button is enabled when every question of the page has a value. */
export function isPageComplete(page: BlockPage): boolean {
  return page.questions.length > 0 && unansweredKeys(page).length === 0;
}

/**
 * Keys on the page that were not on the page before: follow-ups that an answer just enabled.
 * `before` is null on the first render of a block, when nothing counts as new.
 */
export function newKeys(before: readonly string[] | null, page: BlockPage): string[] {
  if (before === null) return [];
  const known = new Set(before);
  return page.questions.map((q) => q.key).filter((k) => !known.has(k));
}

/**
 * The question to move focus to after a re-render: the first unanswered one, and only when a
 * follow-up appeared. Undefined means focus stays where the user is.
 */
export function focusTarget(before: readonly string[] | null, page: BlockPage): string | undefined {
  if (newKeys(before, page).length === 0) return undefined;
  return unansweredKeys(page)[0];
}

/** Back exists on every block but the first one of the return. */
export function hasPreviousBlock(
  step: Pick<Step, 'blocks'>,
  page: Pick<BlockPage, 'block'>,
): boolean {
  const first = step.blocks[0];
  return first !== undefined && first.key !== page.block;
}

/** Same block, so the page stays on screen even though the step's own question moved on. */
export function isSameBlock(step: Pick<Step, 'page'>, block: string | undefined): boolean {
  return block !== undefined && step.page?.block === block;
}
