package bg.taxfiller.notification.model

/** Feature flags through the shared flag client; the firm is the targeting key. */
fun interface FeatureFlags {
    fun enabled(
        key: String,
        firmId: String?,
    ): Boolean

    companion object {
        /** X18: the admin panel's e-mail template list, preview and test send (`/v1/admin/templates`). */
        const val ADMIN_EMAIL_TEMPLATES = "admin.email_templates"

        /** AX11: `notify.requested` handling and the `/v1/notifications` routes. */
        const val NOTIFICATIONS = "firm.notifications"

        /** U12: the suppression list is checked before an e-mail is sent. */
        const val EMAIL_SUPPRESSION = "notifications.email_suppression"

        /** U11: e-mail preferences per category, one-click unsubscribe and the `List-Unsubscribe` headers. */
        const val EMAIL_UNSUBSCRIBE = "notifications.email_unsubscribe"

        /** AF20: the daily e-mail digest (the choice, holding mail for it, and the sweep that sends it). */
        const val DIGEST = "notifications.digest"

        /** N12, N13: the client's e-mails of the accountant network (documents asked for, return waiting for approval). */
        const val ACCOUNTANT_NETWORK_EMAIL = "email.accountant_network"

        /** O05: notices to a person's own account (verified, document read, approval requested, access granted or revoked). */
        const val ACCOUNT_EVENTS = "notifications.account_events"

        /** O06: push through Expo (sending, and reading the receipts). Off, push deliveries are skipped `push_off`. Not firm-targeted. */
        const val PUSH = "notifications.push"

        /** AF22: SMS deliveries. Off, an SMS delivery is skipped `sms_off`. Not firm-targeted. */
        const val SMS = "notifications.sms"

        /** AF22: Viber deliveries. Off, a Viber delivery is skipped `viber_off`. Not firm-targeted. */
        const val VIBER = "notifications.viber"

        /**
         * V27: a `restricted` catalogue key sent without `recipientAudience` is refused (`audience_undeclared`). Off, it
         * is sent and counted as `notification.audience.would_refuse`. Firm-targeted (the command's firm).
         */
        const val AUDIENCE_STRICT = "notifications.audience_strict"

        /** AF61: the portal's Notifications page routes (`GET /v1/notifications/sent` and `/catalogue`). Off, both answer 404. */
        const val NOTICES_PAGE = "portal.notices_page"
    }
}

/** Counters for the catalogue path (Micrometer in the application, a fake in tests). Codes only. */
interface NoticeMetrics {
    fun refused(reason: NoticeRefusal)

    /** V27: a command that strict mode would have refused for [reason] and that was sent because the mode is off. */
    fun wouldRefuse(reason: NoticeRefusal)

    fun delivered(
        channel: Channel,
        status: DeliveryStatus,
    )
}

/**
 * Seals push tokens at rest. [index] is a keyed hash, so a token can be found again without opening every row.
 * [binding] ties a sealed value to its row (the device id), so a value copied to another row fails to open.
 */
interface TokenCipher {
    /** The key id new tokens are sealed with (the re-seal job moves every other id to it, P07); empty when none may be used. */
    val activeKeyId: String

    fun seal(
        token: String,
        binding: String,
    ): SealedToken

    fun open(
        sealed: SealedToken,
        binding: String,
    ): String

    /** The lookup index of [token] under the active key (HMAC), unique per device. */
    fun index(token: String): String

    /** [index] under every configured key, the active one first: a device registered before a rotation is still found (P07). */
    fun indexes(token: String): List<String>
}

/** A sealed token and the id of the key that sealed it. */
data class SealedToken(
    val keyId: String,
    val payload: String,
)

/** No key is configured where one is required (an https issuer): device tokens cannot be kept. */
class TokenKeyUnavailableException : RuntimeException("no device token key is configured")
