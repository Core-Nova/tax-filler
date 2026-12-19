/** Sends one page view (same type as on the web). */
export type SendPageView = (route: string) => void;

/**
 * OP03, phone: nothing is counted until the owner decides (a phone has no Do Not Track signal). No flag, consent or
 * network is touched; the web version is `usePageViews.ts`.
 */
export function usePageViews(): void {
  // nothing on iOS and Android
}
