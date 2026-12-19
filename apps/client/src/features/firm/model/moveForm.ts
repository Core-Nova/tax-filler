import type { ReviewMove } from './jobReview';

export interface MoveForm {
  open: ReviewMove | null;
  note: string;
  nra: string;
  day: string;
  error: 'nraNumber' | 'filedAt' | null;
}
