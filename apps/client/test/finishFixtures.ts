import type { CaseInfo } from '../src/interview/types';
import type { Review } from '../src/features/finish/model/types';

export const CASE: CaseInfo = {
  id: 'c1',
  taxYear: 2026,
  currency: 'EUR',
  status: 'in_progress',
  version: 4,
};

export function reviewOf(over: Partial<Review> = {}): Review {
  const text = { bg: 'Текст', en: 'Text' };
  return {
    case: CASE,
    result: { kind: 'refund', amount: '412.50', discount: { eligible: false, amount: '0.00' } },
    cards: [],
    warnings: [
      { code: 'w1', severity: 'WARNING', text, ackRequired: true, blocking: false },
      { code: 'w2', severity: 'WARNING', text, ackRequired: true, blocking: false },
    ],
    verify: [],
    notIncluded: [],
    missingCount: 0,
    canPrepare: true,
    preparation: null,
    previousPreparations: [],
    ...over,
  };
}
