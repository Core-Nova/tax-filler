package bg.taxfiller.__package__.config

import org.springframework.boot.context.properties.ConfigurationProperties

/** `taxfiller.__short__`: NATS, the outbox relay and the flags this environment switches on. */
@ConfigurationProperties("taxfiller.__short__")
data class __Name__Properties(
    val natsUrl: String = "nats://localhost:4222",
    val outbox: Outbox = Outbox(),
    val flags: Flags = Flags(),
) {
    /** The relay that publishes the outbox (the access decision records) to NATS. */
    data class Outbox(
        val relayEnabled: Boolean = true,
        val intervalMs: Long = 2000,
        val batchSize: Int = 50,
        val baseBackoffSeconds: Long = 5,
        val maxBackoffSeconds: Long = 900,
        val retentionDays: Long = 7,
    )

    /** Flag keys switched on for everyone here; every other flag keeps its registry default. */
    data class Flags(
        val enabled: List<String> = emptyList(),
        val environment: String = "local",
    )
}
