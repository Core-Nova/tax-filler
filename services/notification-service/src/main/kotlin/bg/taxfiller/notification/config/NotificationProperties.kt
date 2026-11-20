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

    data class Retry(
        val attempts: Int = 3,
        val firstDelayMillis: Long = 500,
    )
}
