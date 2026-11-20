/**
 * What the screens after a block show from the review (`GET /api/v1/cases/{id}/review`): the
 * reliefs card the engine produced and a provisional amount. Nothing is calculated here; amounts
 * stay decimal strings.
 */
import type { Review, ReviewCard } from '../../finish/model/types';

/** The BFF's id of the card that lists the reliefs (bff.yaml, getReview). */
const RELIEFS_CARD_ID = 'reliefs';

/** The reliefs the answers point to, as the engine reported them; undefined when there are none. */
export function reliefsCard(review: Pick<Review, 'cards'>): ReviewCard | undefined {
  return review.cards.find((c) => c.id === RELIEFS_CARD_ID && c.lines.length > 0);
}

export interface ProvisionalAmount {
  kind: Review['result']['kind'];
  /** Decimal string, no sign. */
  amount: string;
}

/**
 * The provisional amount, shown only once the engine found an income to base it on (an income
 * card exists); before that the figure would be "nothing" for lack of data, not a result.
 */
export function provisionalAmount(
  review: Pick<Review, 'cards' | 'result'>,
): ProvisionalAmount | null {
  const hasIncome = review.cards.some((c) => c.id.startsWith('income.'));
  if (!hasIncome) return null;
  return { kind: review.result.kind, amount: review.result.amount };
}
