package bg.taxfiller.practice.config

import org.springframework.boot.context.properties.ConfigurationProperties

/**
 * `taxfiller.practice`: NATS, identity-service's address, the member consumers, the outbox relay, the flags this environment turns on and the
 * e-signature callback key.
 */
@ConfigurationProperties("taxfiller.practice")
data class PracticeProperties(
    val natsUrl: String = "nats://localhost:4222",
    /** identity-service, which makes the portal invitations. */
    val identityUrl: String = "http://localhost:8081",
    /** The durable consumers of identity's member events; tests switch them off and call the listener. */
    val consumersEnabled: Boolean = true,
    val outbox: Outbox = Outbox(),
    val flags: Flags = Flags(),
    val esign: Esign = Esign(),
    /** First year of each currency of the firm's fees, from the country's packs' `pack.yaml` (CY06): `{1999: BGN, 2026: EUR}`. */
    val currencySince: Map<Int, String> = emptyMap(),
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

    data class Esign(
        /** The shared HMAC key of the e-signature callbacks (`X-Signature`); empty refuses every callback. */
        val callbackSecret: String = "",
    )

    data class Flags(
        /** Flag keys switched on for everyone in this environment; every other flag keeps its registry default. */
        val enabled: List<String> = emptyList(),
        val environment: String = "local",
    )
}
