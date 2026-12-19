// Second public entry of the finish feature (feature-internals-are-private): the case-data loading that the
// approval and history screens share. It lives beside index.ts, not in it, so the index stays free of React and
// providers for the model tests. It exports no component.
export { codeOf, useCaseData } from './hooks/useCaseData';
export type { Load } from './hooks/useCaseData';
export { fetchReview } from './api/loaders';
export { runApprove } from './api/prepare';
