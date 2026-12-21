package bg.taxfiller.filing.model

/** The feature flags filing-service reads, through the shared flag client (libs/flags); never an environment variable directly. */
interface FeatureFlags {
    /** [subject] is the targeting key (the token's `sub`: the taxpayer). */
    fun enabled(
        key: String,
        subject: String?,
    ): Boolean

    companion object {
        /**
         * AC01: a case is decided by its taxpayer's tenancy: the resource carries the case's country and the workspace
         * that holds it (`tax_case.workspace_id`), so a custodian token of that workspace may work on a managed taxpayer's
         * case and a grant is held to its countries. Off (default): the resource is as before AC01.
         */
        const val TAXPAYER_ACCESS = "accountant.taxpayer_access"

        /**
         * AC09: new personal values of a taxpayer are sealed with the taxpayer's own data key (envelope encryption) and
         * moved there by the re-seal job. Off (default): the service-wide field key, as before. Reading never depends on
         * it. Switch it on only after every pod runs a release that reads `dek:1` values.
         */
        const val TAXPAYER_KEYS = "privacy.taxpayer_keys"

        /**
         * AC07: a managed client decides on the prepared return through a one-time link (`/v1/approval-link/...`, with the
         * approval token identity-service issues after the link and the mailed code). Off (default): those routes are 404.
         */
        const val CLIENT_APPROVAL_LINK = "accountant.client_approval_link"

        /**
         * V13: a taxpayer's own case uses and accepts disability answers and details only with the taxpayer's
         * `health_data` consent (identity-service, followed through `user.consent_decided`). Off (default): as before,
         * until the client asks for the consent. A withdrawal deletes the health answers whether the flag is on or not.
         */
        const val HEALTH_DATA_CONSENT = "consent.health_data"

        /**
         * V17: the draft purge (a warning, then deletion of a taxpayer's own unfinished returns unchanged for
         * `draft.period-days`). Off (default) until the owner has chosen the period: nothing is warned or deleted.
         */
        const val DRAFT_PURGE = "privacy.draft_purge"

        /**
         * V40: a return moved to `prepared` is told to billing-service, which marks the taxpayer's paid plans that cover
         * it performed in full (after an early start that ends the right of withdrawal, ЗЗП чл. 57, т. 1 `[verify]`).
         * Targeting key: the taxpayer. Off (default): nothing is recorded or sent. billing's own side is `billing.withdrawal`.
         */
        const val PLAN_PERFORMANCE = "billing.plan_performance"
    }
}
