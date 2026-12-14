package bg.taxfiller.identity.model

/** The feature flags identity-service reads, through the shared flag client (libs/flags); never an environment variable directly. */
interface FeatureFlags {
    fun enabled(key: String): Boolean

    companion object {
        /** Sign in with Google (phase GS, ADR 0002). */
        const val GOOGLE_SIGN_IN = "identity.google_sign_in"
    }
}
