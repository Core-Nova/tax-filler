package bg.taxfiller.practice.config

import org.springframework.boot.context.properties.ConfigurationProperties
import java.math.BigDecimal
import java.time.Period
import java.time.ZoneId

private const val DEFAULT_EVIDENCE_YEARS = 5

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
    /** TX04: the country whose ready-made services the firm product offers (libs/service-catalogue). */
    val country: String = "BG",
    /** First year of each currency of the firm's fees, from the country's packs' `pack.yaml` (CY06): `{1999: BGN, 2026: EUR}`. */
    val currencySince: Map<Int, String> = emptyMap(),
    /** AF56: this service's own OAuth client in identity-service, for the machine token of the sign-up read. */
    val serviceClient: ServiceClient = ServiceClient(),
    val selfSignup: SelfSignup = SelfSignup(),
    val consumer: Consumer = Consumer(),
    val erasure: Erasure = Erasure(),
) {
    /**
     * V48 `[verify]`: how long what a client group signed or approved is kept after the relationship ended, before the group
     * can be deleted while the firm is a customer (the general limitation period, чл. 110 ЗЗД), in whose calendar.
     */
    data class Erasure(
        val evidence: Period = Period.ofYears(DEFAULT_EVIDENCE_YEARS),
        val zone: ZoneId = ZoneId.of("Europe/Sofia"),
    )

    /** V44 `[verify]`: a private person's right of withdrawal from a contract made online with a firm. */
    data class Consumer(
        val withdrawalDays: Long = 14,
        val refundDays: Long = 14,
        /** Whose calendar counts the days. */
        val zone: String = "Europe/Sofia",
        /** First year of each standard VAT rate (percent) of the country, for prices with VAT. */
        val vatRateSince: Map<Int, BigDecimal> = emptyMap(),
    )

    /** Not a data class: the secret must not show in a text form. */
    class ServiceClient(
        val tokenUri: String = "http://localhost:8081/oauth2/token",
        val clientId: String = "taxfiller-practice-service",
        /** Empty: no machine token, so a sign-up cannot be read and its event waits for the next delivery. */
        val clientSecret: String = "",
    ) {
        override fun toString(): String = "ServiceClient($clientId)"
    }

    data class SelfSignup(
        /** The version of the firm-news consent text the sign-up page shows, when identity does not name one. */
        val newsTextVersion: String = "firm-news-2026-12",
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
