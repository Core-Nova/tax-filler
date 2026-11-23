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
    /** Secure flag of the session cookie; null (the default) means: on exactly when [issuer] is https. */
    val cookieSecure: Boolean? = null,
    /** NATS server the email command is published to. */
    val natsUrl: String = "nats://localhost:4222",
    /** Language of the emails identity-service asks for; accounts have no language setting yet. */
    val defaultLocale: String = "bg",
    val accessTokenMinutes: Long = 10,
    val refreshTokenHours: Long = 12,
    /** A rotated refresh token presented again within this time is refused without ending the session (refresh race). */
    val refreshReuseGrace: java.time.Duration = java.time.Duration.ofSeconds(10),
    val clients: Clients,
    val mfa: Mfa = Mfa(),
    val devSeed: DevSeed = DevSeed(),
    val passwordReset: PasswordReset = PasswordReset(),
) {
    data class Clients(
        val bff: Client,
        val mobile: Client,
        /** The admin panel's own client: only staff roles may sign in through it. */
        val admin: Client,
        /** Machine client of the BFF (client credentials, scope flags:read only). */
        val bffService: Client,
    )

    data class Client(
        val id: String,
        val secret: String? = null,
        val redirectUris: List<String> = emptyList(),
    )

    /** Second factor settings. [encryptionKey] protects TOTP secrets at rest; the default is for development only. */
    data class Mfa(
        val encryptionKey: String = "dev-mfa-encryption-key",
        val issuerLabel: String = "TaxFiller",
        val maxFailedAttempts: Int = 5,
        val lockMinutes: Long = 5,
    )

    /** Password reset (D12): how long a link lives and how many requests one address and one client address may make per window. */
    data class PasswordReset(
        val tokenMinutes: Long = 30,
        val perAddressLimit: Int = 3,
        val perIpLimit: Int = 10,
        val windowMinutes: Long = 60,
    )

    /** Development-only staff accounts, see DevSeedRunner. Active only with profile dev or local. */
    data class DevSeed(
        val file: String = "dev-admins.env",
    )
}

@SpringBootApplication
@EnableConfigurationProperties(IdentityProperties::class)
class IdentityApplication

fun main(args: Array<String>) {
    runApplication<IdentityApplication>(*args)
}
