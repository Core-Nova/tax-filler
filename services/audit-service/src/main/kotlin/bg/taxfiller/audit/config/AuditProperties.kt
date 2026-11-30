package bg.taxfiller.audit.config

import org.springframework.boot.context.properties.ConfigurationProperties

/** `taxfiller.audit`: the event consumers, the scheduled jobs and the retention period. */
@ConfigurationProperties("taxfiller.audit")
data class AuditProperties(
    val nats: Nats = Nats(),
    val jobs: Jobs = Jobs(),
    /** Whole calendar years kept before the current one (design A-PV-5); the database refuses fewer than 5. */
    val retentionYears: Int = 5,
) {
    data class Nats(
        val enabled: Boolean = true,
        val url: String = "nats://localhost:4222",
    )

    data class Jobs(
        val enabled: Boolean = true,
        val verifyCron: String = "0 30 1 * * *",
        val retentionCron: String = "0 0 3 * * *",
    )
}
