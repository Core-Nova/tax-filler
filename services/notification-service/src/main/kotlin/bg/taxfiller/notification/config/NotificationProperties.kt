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
    val flags: Flags = Flags(),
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
        val sms: String = "log",
        val viber: String = "log",
        /** `kid1:base64key,kid2:base64key` (32 bytes each); empty = development key, refused behind an https issuer. */
        val tokenKeys: String = "",
        val tokenKeyActive: String = "",
        val maxAttempts: Int = 5,
        val firstRetrySeconds: Long = 30,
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
