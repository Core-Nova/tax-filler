package bg.taxfiller.notification.config

import org.springframework.boot.context.properties.ConfigurationProperties

@ConfigurationProperties("taxfiller.notification")
data class NotificationProperties(
    /** `smtp` delivers; `log` accepts and forgets (tests). */
    val sender: String = "smtp",
    val mailFrom: String,
    /** Hosts a link in an email may point at. Empty means any host. */
    val allowedLinkHosts: List<String> = emptyList(),
    val nats: Nats,
    val retry: Retry = Retry(),
    val erasure: Erasure = Erasure(),
    val notices: Notices = Notices(),
    val email: Email = Email(),
    val identity: Identity = Identity(),
    val flags: Flags = Flags(),
    val caseMail: CaseMail = CaseMail(),
    val planMail: PlanMail = PlanMail(),
    val texts: Texts = Texts(),
) {
    data class Nats(
        val enabled: Boolean = true,
        val url: String = "nats://localhost:4222",
        val stream: String = "NOTIFY",
        val streamSubjects: List<String> = listOf("notify.>"),
        val subject: String = "notify.email.requested",
        val durable: String = "notification-service",
    )

    /** M14: the `user.deleted` consumer and the outbox relay of `user.erasure_completed` (tests switch both off). */
    data class Erasure(
        val enabled: Boolean = true,
        val durable: String = "notification-service-user-deleted",
    )

    /**
     * AX11: the `notify.requested` consumer and the delivery timer ([enabled], off in tests), links, providers and the
     * device token keys. Providers: `push` `expo` or `log`; `sms` and `viber` `log` only until a provider is chosen.
     */
    data class Notices(
        val enabled: Boolean = true,
        val durable: String = "notification-notify-requested",
        val webBase: String = "http://localhost:8082",
        val appScheme: String = "taxfiller://",
        val push: String = "log",
        val expoUrl: String = "https://exp.host/--/api/v2/push/send",
        val expoAccessToken: String = "",
        /** `log`, `dev` (in-memory sink) or `http` (a provider at [smsUrl]); the vendor is an owner decision (AF22). */
        val sms: String = "log",
        val smsUrl: String = "",
        val smsToken: String = "",
        val viber: String = "log",
        val viberUrl: String = "",
        val viberToken: String = "",
        /** `kid1:base64key,kid2:base64key` (32 bytes each); empty = development key, refused behind an https issuer. */
        val tokenKeys: String = "",
        val tokenKeyActive: String = "",
        val maxAttempts: Int = 5,
        val firstRetrySeconds: Long = 30,
    )

    /**
     * U11 and U12: secrets and links of the suppression list, the delivery webhook and one-click unsubscribe. A blank
     * secret switches its part off: the webhook refuses every call, no hash is made, no link is put in a mail.
     */
    data class Email(
        /** HMAC key shared with the mail provider (or its relay) for `POST /v1/webhooks/email-events`. */
        val eventsSecret: String = "",
        /** HMAC key of the address hashes on the suppression list. Changing it makes the list unreadable: keep it. */
        val addressHashKey: String = "",
        /** HMAC key of the unsubscribe tokens. */
        val unsubscribeSecret: String = "",
        /** Where this service is reachable from a mail reader (the unsubscribe link is `<base>/v1/email/unsubscribe/<token>`). */
        val publicBase: String = "http://localhost:8086",
        val unsubscribeDays: Long = 90,
        val eventsMaxBytes: Int = 65536,
        val eventsMaxSkewSeconds: Long = 300,
    )

    /**
     * Where a notice's address comes from: identity-service at [url], asked with this service's own OAuth client. A blank
     * [url], or in development a blank [clientSecret], means no lookups: e-mail of the catalogue path is skipped.
     */
    data class Identity(
        val url: String = "",
        val clientId: String = "taxfiller-notification-service",
        val clientSecret: String = "",
    ) {
        companion object {
            /** Public development value of application.yml; refused behind an https issuer. */
            const val DEV_CLIENT_SECRET = "dev-notification-service-secret"
        }
    }

    /**
     * N12, N13: the consumers of filing-service's `case.documents_requested` and `case.awaiting_approval` on the FILING
     * stream ([enabled], off in tests; durables in `CaseMailKind`). Whether a mail goes out is the flag
     * `email.accountant_network`.
     */
    data class CaseMail(
        val enabled: Boolean = true,
    )

    /**
     * V14: the consumers of billing-service's `billing.plan.purchased.v1` and `billing.plan.withdrawn.v1` on the BILLING
     * stream ([enabled], off in tests; durables in `PlanMailKind`). [zone] is the zone of the dates in the mails and
     * [refundDays] the refund period after a withdrawal (draft, `[verify]` ЗЗП чл. 55). No flag here: billing-service
     * publishes the events only behind `billing.withdrawal`.
     */
    data class PlanMail(
        val enabled: Boolean = true,
        val zone: String = "Europe/Sofia",
        val refundDays: Long = 14,
    )

    /**
     * AF21: the text webhook's secret (blank: every call refused), the price of one SMS part and one Viber message, and
     * the currency of both (decimal strings; the vendor and its prices are an owner decision), and whether the consumer
     * of `notify.sms.requested` runs (off in tests).
     */
    data class Texts(
        val eventsSecret: String = "",
        val priceSms: java.math.BigDecimal = java.math.BigDecimal.ZERO,
        val priceViber: java.math.BigDecimal = java.math.BigDecimal.ZERO,
        val currency: String = "EUR",
        val commandsEnabled: Boolean = true,
        val durable: String = "notification-sms-requested",
    )

    /** Flag keys switched on for everyone in this environment; every other flag keeps its registry default. */
    data class Flags(
        val enabled: List<String> = emptyList(),
        val environment: String = "local",
    )

    data class Retry(
        val attempts: Int = 3,
        val firstDelayMillis: Long = 500,
    )
}
