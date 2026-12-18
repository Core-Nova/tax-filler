package bg.taxfiller.insights.config

import org.springframework.boot.context.properties.ConfigurationProperties

/**
 * `taxfiller.insights`: NATS, the consumers, the rebuild at start-up, the outbox relay of decision records, the Today
 * page's product defaults and the flags this environment turns on.
 */
@ConfigurationProperties("taxfiller.insights")
data class InsightsProperties(
    val natsUrl: String = "nats://localhost:4222",
    /** The durable consumers of the firm events; tests switch them off and call the listeners. */
    val consumersEnabled: Boolean = true,
    /** Replays every subscribed stream from its start once at start-up (the rebuild command). */
    val rebuildOnStart: Boolean = false,
    val outbox: Outbox = Outbox(),
    val today: Today = Today(),
    val reports: Reports = Reports(),
    val billing: Billing = Billing(),
    val work: Work = Work(),
    val flags: Flags = Flags(),
) {
    /** Reports and the planner: a member's working hours a day (work-service's capacity default, 8). */
    data class Reports(
        val hoursPerDay: String = "8",
    )

    /** billing-service, read with the caller's token for invoice totals (aging and revenue); a slower answer is `partial`. */
    data class Billing(
        val url: String = "http://localhost:8096",
        val timeoutMs: Long = 2000,
    )

    /** work-service, read with the caller's token for the value of logged time (AF24, profitability); a slower answer is `partial`. */
    data class Work(
        val url: String = "http://localhost:8092",
        val timeoutMs: Long = 2000,
    )

    /** Product defaults of the Today page (not tax rules). */
    data class Today(
        val zone: String = "Europe/Sofia",
        val atRiskDays: Long = 7,
        val expiringDays: Long = 30,
        val targetHours: String = "40.00",
    )

    data class Outbox(
        /** On by default; tests switch it off and run the relay themselves. */
        val relayEnabled: Boolean = true,
        val intervalMs: Long = 2000,
        val batchSize: Int = 50,
        val baseBackoffSeconds: Long = 5,
        val maxBackoffSeconds: Long = 900,
        val retentionDays: Long = 7,
    )

    data class Flags(
        /** Flag keys switched on for everyone in this environment; every other flag keeps its registry default. */
        val enabled: List<String> = emptyList(),
        val environment: String = "local",
    )
}
