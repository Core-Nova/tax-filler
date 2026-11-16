package bg.taxfiller.admin.config

import org.springframework.boot.context.properties.ConfigurationProperties

@ConfigurationProperties("taxfiller.admin")
data class AdminProperties(
    /** The environment this instance serves when a call does not name one. */
    val environment: String = "dev",
    val environments: List<String> = listOf("dev", "staging", "prod"),
    val nats: Nats = Nats(),
) {
    data class Nats(
        val enabled: Boolean = true,
        val url: String = "nats://localhost:4222",
    )
}
