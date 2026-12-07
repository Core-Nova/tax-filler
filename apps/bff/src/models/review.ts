import type { components } from '@taxfiller/api-types';

type Review = components['schemas']['Review'];

export type ReviewLine = components['schemas']['ReviewLine'];
export type ReviewCard = Review['cards'][number];
export type ReviewWarning = Review['warnings'][number];
export type ReviewResult = Review['result'];

/**
 * Something the person's answers led to that this return does not contain: the interview ended in a
 * handoff stop screen (only an accountant can file it). The review lists it as "not included".
 */
export type NotIncluded = Review['notIncluded'][number];
