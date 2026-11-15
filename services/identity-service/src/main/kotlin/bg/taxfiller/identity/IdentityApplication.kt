package bg.taxfiller.identity

import org.springframework.boot.autoconfigure.SpringBootApplication
import org.springframework.boot.context.properties.ConfigurationProperties
import org.springframework.boot.context.properties.EnableConfigurationProperties
import org.springframework.boot.runApplication

@ConfigurationProperties("taxfiller.identity")
data class IdentityProperties(
    val issuer: String,
    val audience: String,
    val publicBaseUrl: String,
    val mailFrom: String,
    val accessTokenMinutes: Long = 10,
    val refreshTokenHours: Long = 12,
    val clients: Clients,
) {
    data class Clients(
        val bff: Client,
        val mobile: Client,
    )

    data class Client(
        val id: String,
        val secret: String? = null,
        val redirectUris: List<String>,
    )
}

@SpringBootApplication
@EnableConfigurationProperties(IdentityProperties::class)
class IdentityApplication

fun main(args: Array<String>) {
    runApplication<IdentityApplication>(*args)
}
