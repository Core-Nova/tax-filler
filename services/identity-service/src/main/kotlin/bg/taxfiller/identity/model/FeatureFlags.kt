package bg.taxfiller.identity.model

/** The feature flags identity-service reads, through the shared flag client (libs/flags); never an environment variable directly. */
interface FeatureFlags {
    fun enabled(key: String): Boolean

    companion object {
        /** Sign in with Google (phase GS, ADR 0002). */
        const val GOOGLE_SIGN_IN = "identity.google_sign_in"

        /**
         * AC03: an accountant without an active firm gets their own workspace as `ws` (no `ws_roles`). Off until AC04 makes
         * the services that read `ws` as a firm id (notification preferences, flag targeting, firm records) tell the kinds apart.
         */
        const val OWN_WORKSPACE_CLAIM = "identity.own_workspace_claim"
    }
}
