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
    }
}
