package bg.taxfiller.billing.config

import org.springframework.boot.context.properties.ConfigurationProperties

/**
 * `taxfiller.billing`: NATS, the consumers, practice-service's address, the outbox relay, the invoice rules (`[verify]`
 * VAT rates, the payment term) and the flags this environment turns on.
 */
@ConfigurationProperties("taxfiller.billing")
data class BillingProperties(
    val natsUrl: String = "nats://localhost:4222",
    /** The durable consumers (identity members, practice access); tests switch them off and call the listeners. */
    val consumersEnabled: Boolean = true,
    /** practice-service, read with the caller's token for the fee of an engagement an invoice line names. */
    val practiceUrl: String = "http://localhost:8091",
    val outbox: Outbox = Outbox(),
    val invoices: Invoices = Invoices(),
    val flags: Flags = Flags(),
) {
    /** `[verify]` against ЗДДС: the VAT rates a line may carry (percent) and the default; the days from issue to due. */
    data class Invoices(
        val vatRates: List<String> = listOf("20", "0"),
        val defaultVatRate: String = "20",
        val paymentTermDays: Long = 14,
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
