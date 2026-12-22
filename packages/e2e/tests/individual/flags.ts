/**
 * The flags of the individual client journey (AF56 to AF62), as the e2e stack has them (scripts/lib/dev-stack-env.mjs,
 * `JOURNEY`), and the reason a spec gives when one of them is off.
 *
 * Two kinds:
 * - service flags, read from each service's own `*_FLAGS_ENABLED` variable: `pnpm dev:stack -- --e2e` sets them, so the
 *   API specs need nothing more;
 * - client flags (`client: true` in flags/registry.yaml): the BFF reads them from admin-service's snapshot and gives them
 *   to the app. A browser spec pins them with `test.use({ flags: { ...PINNED_FLAGS, ...JOURNEY_CLIENT_FLAGS } })`
 *   (fixtures.ts) or an anonymous page with `pinFlags(page, JOURNEY_CLIENT_FLAGS)`; the API specs do not need them.
 */
export const JOURNEY_CLIENT_FLAGS: Record<string, boolean> = {
  'portal.public_page': true,
  'portal.questionnaire': true,
  'portal.return_documents': true,
  'portal.journey': true,
  'portal.return_summary': true,
  'portal.notices_page': true,
};

/** Every flag the journey needs on, for the skip message of a spec. */
export const JOURNEY_SERVICE_FLAGS = [
  'portal.public_page',
  'portal.self_signup',
  'portal.questionnaire',
  'portal.return_documents',
  'portal.journey',
  'portal.return_summary',
  'portal.notices_page',
  'billing.invoice_notice',
  'privacy.taxpayer_keys',
];

/** Why a journey spec skipped itself when `flag` answered 404 (the services answer 404 while a flag is off). */
export function flagOff(flag: string): string {
  return `${flag} is off in this stack: start it with "pnpm dev:stack -- --e2e" (scripts/lib/dev-stack-env.mjs) or set the *_FLAGS_ENABLED variables of packages/e2e/README.md, "Individual client journey"`;
}
