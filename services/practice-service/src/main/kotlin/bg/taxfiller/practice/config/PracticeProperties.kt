package bg.taxfiller.practice.config

import org.springframework.boot.context.properties.ConfigurationProperties

/** `taxfiller.practice`: NATS, the member consumers, the outbox relay and the flags this environment turns on. */
@ConfigurationProperties("taxfiller.practice")
data class PracticeProperties(
    val natsUrl: String = "nats://localhost:4222",
    /** The durable consumers of identity's member events; tests switch them off and call the listener. */
    val consumersEnabled: Boolean = true,
    val outbox: Outbox = Outbox(),
    val flags: Flags = Flags(),
) {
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
