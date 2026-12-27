package bg.taxfiller.engine.model

/** The feature flags tax-engine reads besides the per-country ones ([JurisdictionFlags]), through the shared flag client. */
fun interface FeatureFlags {
    /** [subject] is the targeting key (the token's `sub`: the taxpayer, also under a delegation). */
    fun enabled(
        key: String,
        subject: String?,
    ): Boolean

    companion object {
        /**
         * AF60: the payment details of a year's return (`GET /v1/{country}/{year}/payment`) for the individual client's
         * return summary. Targeting key: the taxpayer. Off (default): the route is 404 `not_found`.
         */
        const val RETURN_SUMMARY = "portal.return_summary"

        /**
         * TX03: what a person files and pays (`obligation-questions` and `obligations`). Targeting key: the caller. Off
         * (default): both routes are 404 `not_found`.
         */
        const val OBLIGATIONS = "portal.obligations"

        /** TX23: a person's quarterly advance tax (`advance-tax/compute`). Targeting key: the caller. Off (default): 404 `not_found`. */
        const val ADVANCE_TAX = "portal.advance_tax"
    }
}
