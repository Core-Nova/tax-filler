package bg.taxfiller.admin.config

import org.springframework.boot.context.properties.ConfigurationProperties
import java.time.Duration

@ConfigurationProperties("taxfiller.admin")
data class AdminProperties(
    /** The environment this instance serves when a call does not name one. */
    val environment: String = "dev",
    val environments: List<String> = listOf("dev", "staging", "prod"),
    val nats: Nats = Nats(),
    val analytics: Analytics = Analytics(),
) {
    data class Nats(
        val enabled: Boolean = true,
        val url: String = "nats://localhost:4222",
    )

    /** OP03: the self-hosted Umami read for the Usage screen; empty url or website id means off. */
    data class Analytics(
        val url: String = "",
        val websiteId: String = "",
        val username: String = "",
        val password: String = "",
        val timeout: Duration = Duration.ofSeconds(3),
    )
}
