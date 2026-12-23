// Second public entry of the links feature (feature-internals-are-private): the hook that clears a one-time return
// query. It lives beside index.ts, not in it, so the index (imported by many native screens) does not load expo-router.
export { useClearQuery } from './hooks/useClearQuery';
