package bg.taxfiller.accounting.config

import org.springframework.boot.context.properties.ConfigurationProperties
import java.time.Duration

private const val DEFAULT_TIMEOUT_SECONDS = 10L
private const val DEFAULT_RETENTION_YEARS = 10L

/**
 * `taxfiller.accounting`: NATS, the consumers, the outbox relay, the flags this environment switches on, the country
 * whose rule pack is asked, the services that are asked, and the retention of the books.
 */
@ConfigurationProperties("taxfiller.accounting")
data class AccountingProperties(
    val natsUrl: String = "nats://localhost:4222",
    /** The durable consumers (identity members, practice clients); tests switch them off and call the listeners. */
    val consumersEnabled: Boolean = true,
    /** The country of the firm product (ISO 3166-1 alpha-2): tax-engine's jurisdiction path. */
    val country: String = "BG",
    /** practice-service (which client an entity belongs to) and tax-engine (the VAT rules), asked with the caller's token. */
    val practiceUrl: String = "http://localhost:8091",
    val engineUrl: String = "http://localhost:8083",
    /** The connect and read timeout of one call to them. */
    val callTimeout: Duration = Duration.ofSeconds(DEFAULT_TIMEOUT_SECONDS),
    val retention: Retention = Retention(),
    val outbox: Outbox = Outbox(),
    val flags: Flags = Flags(),
) {
    /** `[verify]`: how many years after their last year the books are kept (accounting registers, ЗСч чл. 12). */
    data class Retention(
        val years: Long = DEFAULT_RETENTION_YEARS,
    )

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
