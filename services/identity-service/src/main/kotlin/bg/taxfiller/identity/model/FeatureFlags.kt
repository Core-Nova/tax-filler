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

        /**
         * AC05: the custodian token exchange (`taxpayer_id` at the token endpoint). Off until managed taxpayers exist
         * (AC06) and the services deciding custodian records verify `ws` (`Subjects.ofVerified`).
         */
        const val CUSTODIAN_EXCHANGE = "identity.custodian_exchange"

        /**
         * AC06: the managed clients of a workspace (`/v1/workspaces/{id}/clients`) and the claim by sign-up
         * (`/v1/client-claims`). The same key as the BFF's client routes, so one switch opens the whole feature. Off: those
         * routes answer 404 `not_found`.
         */
        const val MANAGED_CLIENTS = "accountant.workspace_clients"

        /**
         * AC07: client approval by one-time link for managed clients (`/v1/workspaces/{id}/clients/{taxpayerId}/approval-links`
         * and the public `/v1/approval-links/open|code|verify`). Off: those routes answer 404 `not_found`.
         */
        const val CLIENT_APPROVAL_LINK = "accountant.client_approval_link"
    }
}
