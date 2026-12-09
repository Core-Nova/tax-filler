package bg.taxfiller.compliance.config

import org.springframework.boot.context.properties.ConfigurationProperties
import java.time.Period

/**
 * `taxfiller.compliance`: NATS, the consumers, the outbox relay, the flags this environment turns on, the field keys
 * and the review rules (`[verify]` placeholders).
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
) {
    data class Crypto(
        /** `kid1:base64key,kid2:base64key` (32 bytes each, AES-256); empty = development key, refused behind https. */
        val fieldKeys: String = "",
        /** The key id new values are sealed with; empty = the first of [fieldKeys]. */
        val activeKey: String = "",
    )

    /** `[verify]`: the next review after an approval by rating, and the oldest register extract the `reg` check takes. */
    data class Review(
        val low: Period = Period.ofYears(2),
        val medium: Period = Period.ofYears(1),
        val high: Period = Period.ofMonths(6),
        val extractMaxAge: Period = Period.ofMonths(6),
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
