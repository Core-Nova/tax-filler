package bg.taxfiller.engine.config

import org.springframework.boot.context.properties.ConfigurationProperties

/**
 * `taxfiller.engine.registry` (CY07): the pack registry's settings, the bundle store, the per-country flags this
 * environment sets and the outbox relay of the decision records.
 */
@ConfigurationProperties("taxfiller.engine.registry")
data class RegistryProperties(
    /** Status of an image pack registered at start: `open` (serve it at once) or `draft` (wait for two admins). */
    val seedStatus: String = "open",
    /** The country whose newest open year is the default jurisdiction. */
    val defaultCountry: String = "BG",
    /** Seconds a served pack's status is cached per instance. */
    val cacheSeconds: Long = 15,
    val bundles: Bundles = Bundles(),
    val flags: Flags = Flags(),
    val outbox: Outbox = Outbox(),
    val natsUrl: String = "nats://localhost:4222",
) {
    /** The S3 bucket of pack bundles; the credentials come from the environment (development defaults locally). */
    data class Bundles(
        val endpoint: String = "http://localhost:8333",
        val region: String = "us-east-1",
        val bucket: String = "rulepacks",
        val accessKey: String = "",
        val secretKey: String = "",
    )

    /**
     * Flags this environment sets for everyone until the service reads admin-service's snapshot (it needs a service
     * token): keys listed in [enabled] are on, in [disabled] off; every other flag keeps its registry default.
     */
    data class Flags(
        val enabled: List<String> = emptyList(),
        val disabled: List<String> = emptyList(),
        val environment: String = "local",
    )

    /** The relay that publishes the decision records to the AUDIT stream; tests switch it off. */
    data class Outbox(
        val relayEnabled: Boolean = true,
    )
}
