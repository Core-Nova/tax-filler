package bg.taxfiller.filing.config

import org.springframework.boot.context.properties.ConfigurationProperties

/** The `taxfiller.filing.*` settings: where tax-engine and NATS are, and the document event consumer's switches. */
@ConfigurationProperties("taxfiller.filing")
data class FilingProperties(
    val engineUrl: String,
    /**
     * ISO 3166-1 alpha-2 country of the deadline reminders, which work per tax year rather than per case. Cases carry
     * their own country (CY09); new ones take it from the request or the registry's default, never from here.
     */
    val country: String = "BG",
    val natsUrl: String = "nats://localhost:4222",
    /** Off in tests that do not need the document event consumer. */
    val consumerEnabled: Boolean = true,
    /** Prefix of the durable consumer names; tests use their own so they never compete with a running service. */
    val consumerPrefix: String = "filing",
)
