/**
 * The versions of the three legal texts the person sees (V14, ЗЗП чл. 50, 52а, 55, 57 [verify]): the express request that
 * the service start before the withdrawal period ends, the acknowledgement about the right of withdrawal, and the
 * withdrawal statement. They are sent with the purchase and the withdrawal, and billing-service records each with the
 * time it received it.
 *
 * MUST MATCH billing-service's configured versions (`taxfiller.billing.plans.withdrawal.request-versions`,
 * `acknowledgement-versions`, `statement-versions`, README "Paid plans and withdrawal"): billing refuses any version it
 * does not list (400 `unknown_version`). When a text in `i18n/planMessages.ts` changes, add a new version here AND in
 * billing's configuration, in the same release, and keep the old wording in the legal archive.
 */
export const PLAN_TEXT_VERSIONS = {
  request: '2026-12',
  acknowledgement: '2026-12',
  statement: '2026-12',
} as const;
