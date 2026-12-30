package bg.taxfiller.compliance.config

import org.springframework.boot.context.properties.ConfigurationProperties
import java.time.Period

private const val DEFAULT_RESEAL_INTERVAL_MS = 300_000L
private const val DEFAULT_RESEAL_BATCH = 200

/**
 * `taxfiller.compliance`: NATS, the consumers, the outbox relay, the flags this environment turns on, the field keys,
 * the review rules and the retention period (`[verify]` placeholders) and the sweeps.
 */
@ConfigurationProperties("taxfiller.compliance")
data class ComplianceProperties(
    val natsUrl: String = "nats://localhost:4222",
    /** The durable consumers (identity members, practice access); tests switch them off and call the listeners. */
    val consumersEnabled: Boolean = true,
    val outbox: Outbox = Outbox(),
    val flags: Flags = Flags(),
    val crypto: Crypto = Crypto(),
    val review: Review = Review(),
    val retention: Retention = Retention(),
    val sweep: Sweep = Sweep(),
) {
    data class Crypto(
        /** `kid1:base64key,kid2:base64key` (32 bytes each, AES-256); empty = development key, refused behind https. */
        val fieldKeys: String = "",
        /** The key id new values are sealed with; empty = the first of [fieldKeys]. */
        val activeKey: String = "",
        /** The re-seal job (P07): moves sealed values and the owners' indexes to the active key; tests switch it off and call it. */
        val resealEnabled: Boolean = true,
        val resealIntervalMs: Long = DEFAULT_RESEAL_INTERVAL_MS,
        val resealBatch: Int = DEFAULT_RESEAL_BATCH,
    )

    /** `[verify]`: the next review after an approval by rating, and the oldest register extract the `reg` check takes. */
    data class Review(
        val low: Period = Period.ofYears(2),
        val medium: Period = Period.ofYears(1),
        val high: Period = Period.ofMonths(6),
        val extractMaxAge: Period = Period.ofMonths(6),
        /** How long before the review date the reminder goes out (a product default, not a legal rule). */
        val reminderLead: Period = Period.ofDays(30),
    )

    /** `[verify]`: how long a former client's files are kept after the relationship ends (the design says 5 years). */
    data class Retention(
        val period: Period = Period.ofYears(5),
        /** The most a partner may add to it for one file (ЗМИП чл. 67, ал. 6). */
        val maxExtension: Period = Period.ofYears(2),
    )

    /** The re-review reminders and the retention sweep; tests switch the timer off and call the services. */
    data class Sweep(
        val enabled: Boolean = true,
        val intervalMs: Long = 3_600_000,
        val batchSize: Int = 100,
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
