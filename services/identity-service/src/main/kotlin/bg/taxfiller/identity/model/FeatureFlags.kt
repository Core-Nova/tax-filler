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

        /**
         * AF21: the account's phone number, verified with a code by SMS (`/v1/users/me/phone`), and its use for SMS and
         * Viber notices. Off: those routes answer 404 `not_found` and the contact-point lookup gives no number, so nothing
         * is texted whatever notification-service's own flags say (a kill switch); the stored numbers stay.
         */
        const val PHONE_NUMBER = "identity.phone_number"

        /** V07: the `terms_changed` e-mail before a material new version of the terms or the privacy notice applies. */
        const val EMAIL_TERMS_CHANGED = "email.terms_changed"

        /**
         * V17: the inactivity purge (warning e-mail, then deletion of accounts unused for `inactive-account.period-days`).
         * Off (the default) until the owner has chosen the period and the privacy notice states it: nothing is warned or
         * deleted.
         */
        const val INACTIVITY_PURGE = "privacy.inactivity_purge"

        /**
         * V49: deletes accounts whose address was not confirmed within `unconfirmed-account.period-days`. Off (the default)
         * until the owner has chosen the period: nothing is deleted.
         */
        const val UNCONFIRMED_PURGE = "privacy.unconfirmed_purge"

        /**
         * AF56: sign-up from a firm's public page (`origin` and `displayName` on `POST /v1/users`, the event at verification,
         * `POST /v1/firm-self-joins`, `GET /v1/internal/self-signups/{signupId}` and the self sign-up contacts). Off: the
         * two fields are ignored as unknown fields are, the routes answer 404 `not_found`, and a portal access is followed
         * as before.
         */
        const val SELF_SIGNUP = "portal.self_signup"

        /**
         * AF57: a portal contact gives the firm she is a contact of a grant for her return, in person
         * (`POST /v1/delegations/firm`). Off: that route answers 404 `not_found`; the grant is seen and ended as any other.
         */
        const val QUESTIONNAIRE = "portal.questionnaire"

        /**
         * V48 (ADR 0007): a partner asks for the deletion of the firm or of one client group. Off (the default): the routes
         * answer 404 and no request moves on; a deletion that already started is finished all the same.
         */
        const val FIRM_ERASURE = "firm.data_erasure"
    }
}
