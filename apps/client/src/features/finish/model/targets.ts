import type { EditTarget } from '../../../api/finishTypes';

/** The route behind an edit target: the exact place to fix. */
export function hrefFor(target: EditTarget): string {
  const key = encodeURIComponent(target.key);
  switch (target.screen) {
    case 'interview':
      return `/interview/${key}`;
    case 'documents':
      return `/documents?focus=${key}`;
    default:
      return `/details?focus=${key}`;
  }
}

/** Where "continue" goes from home or documents: the list of what is missing, else the review. */
export function finishRoute(missingCount: number): '/finish' | '/review' {
  return missingCount > 0 ? '/finish' : '/review';
}
