package bg.taxfiller.identity.config

import bg.taxfiller.identity.IdentityProperties
import bg.taxfiller.security.Scopes
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.security.crypto.password.PasswordEncoder
import org.springframework.security.oauth2.core.AuthorizationGrantType
import org.springframework.security.oauth2.core.ClientAuthenticationMethod
import org.springframework.security.oauth2.core.oidc.OidcScopes
import org.springframework.security.oauth2.server.authorization.client.InMemoryRegisteredClientRepository
import org.springframework.security.oauth2.server.authorization.client.RegisteredClient
import org.springframework.security.oauth2.server.authorization.client.RegisteredClientRepository
import org.springframework.security.oauth2.server.authorization.settings.ClientSettings
import org.springframework.security.oauth2.server.authorization.settings.TokenSettings
import java.time.Duration

/** The OAuth clients: the BFF (confidential; also token exchange), the admin panel (confidential, staff only), the mobile app (public) and one machine client each for the BFF and notification-service. */
@Configuration
class ClientsConfig(
    private val props: IdentityProperties,
) {
    @Bean
    fun registeredClientRepository(encoder: PasswordEncoder): RegisteredClientRepository =
        InMemoryRegisteredClientRepository(
            confidentialUserClient("client-bff", props.clients.bff, encoder, exchangesTokens = true),
            confidentialUserClient("client-admin", props.clients.admin, encoder),
            publicUserClient(),
            machineClient("client-bff-service", props.clients.bffService, Scopes.FLAGS_READ, encoder),
            notificationServiceClient(encoder),
        )

    private fun tokens(): TokenSettings =
        TokenSettings
            .builder()
            .accessTokenTimeToLive(Duration.ofMinutes(props.accessTokenMinutes))
            .refreshTokenTimeToLive(Duration.ofHours(props.refreshTokenHours))
            .reuseRefreshTokens(false) // rotate on every use
            .build()

    private fun pkceRequired(): ClientSettings =
        ClientSettings
            .builder()
            .requireProofKey(true)
            .requireAuthorizationConsent(false)
            .build()

    /** [exchangesTokens]: the BFF may also exchange an accountant's token for a delegated one (RFC 8693, PV10). */
    private fun confidentialUserClient(
        registrationId: String,
        client: IdentityProperties.Client,
        encoder: PasswordEncoder,
        exchangesTokens: Boolean = false,
    ): RegisteredClient =
        RegisteredClient
            .withId(registrationId)
            .clientId(client.id)
            .clientSecret(encoder.encode(requireNotNull(client.secret) { "${client.id} client secret missing" }))
            .clientAuthenticationMethod(ClientAuthenticationMethod.CLIENT_SECRET_BASIC)
            .authorizationGrantType(AuthorizationGrantType.AUTHORIZATION_CODE)
            .authorizationGrantType(AuthorizationGrantType.REFRESH_TOKEN)
            .apply { if (exchangesTokens) authorizationGrantType(AuthorizationGrantType.TOKEN_EXCHANGE) }
            .redirectUris { it.addAll(client.redirectUris) }
            .scope(OidcScopes.OPENID)
            .scope(OidcScopes.PROFILE)
            .tokenSettings(tokens())
            .clientSettings(pkceRequired())
            .build()

    /**
     * The phone app cannot keep a secret: a public client, authorization code with PKCE (S256 only, Spring refuses `plain`),
     * refresh tokens that rotate with reuse detection (G10: `PublicClientAuthentication`, `TokenGeneratorConfig`).
     */
    private fun publicUserClient(): RegisteredClient =
        RegisteredClient
            .withId("client-mobile")
            .clientId(props.clients.mobile.id)
            .clientAuthenticationMethod(ClientAuthenticationMethod.NONE)
            .authorizationGrantType(AuthorizationGrantType.AUTHORIZATION_CODE)
            .authorizationGrantType(AuthorizationGrantType.REFRESH_TOKEN)
            .redirectUris { it.addAll(nativeRedirectUris(props.clients.mobile.redirectUris, props.issuer.startsWith("https://"))) }
            .scope(OidcScopes.OPENID)
            .scope(OidcScopes.PROFILE)
            .tokenSettings(tokens())
            .clientSettings(pkceRequired())
            .build()

    /**
     * notification-service asking where an account can be reached: that scope and nothing else. The development secret is public,
     * so like the other development keys it stops the start behind an https issuer.
     */
    private fun notificationServiceClient(encoder: PasswordEncoder): RegisteredClient {
        val client = props.clients.notificationService
        check(!(props.issuer.startsWith("https://") && client.secret == DEV_NOTIFICATION_SECRET)) {
            "NOTIFICATION_SERVICE_CLIENT_SECRET must be set when the issuer is https"
        }
        return machineClient("client-notification-service", client, Scopes.CONTACT_POINTS_READ, encoder)
    }

    /** A service fetching its own token (client credentials): no user, one scope, nothing else can be requested. */
    private fun machineClient(
        registrationId: String,
        client: IdentityProperties.Client,
        scope: String,
        encoder: PasswordEncoder,
    ): RegisteredClient {
        val secret = client.secret
        require(!secret.isNullOrBlank()) { "${client.id} client secret missing" }
        return RegisteredClient
            .withId(registrationId)
            .clientId(client.id)
            .clientSecret(encoder.encode(secret))
            .clientAuthenticationMethod(ClientAuthenticationMethod.CLIENT_SECRET_BASIC)
            .authorizationGrantType(AuthorizationGrantType.CLIENT_CREDENTIALS)
            .scope(scope)
            .tokenSettings(tokens())
            .build()
    }

    companion object {
        /** Public development value of application.yml. */
        private const val DEV_NOTIFICATION_SECRET = "dev-notification-service-secret"

        /**
         * The redirect URIs of the public client: the app's own scheme (`taxfiller://auth/callback`) or https (an app link).
         * Plain http (the web build of the app in development, the erasure smoke script) only while the issuer is plain
         * http as well: behind https any program listening on that address could take the code.
         */
        fun nativeRedirectUris(
            configured: List<String>,
            httpsIssuer: Boolean,
        ): List<String> =
            configured.filter {
                val scheme = it.substringBefore("://", "").lowercase()
                require(scheme.isNotEmpty() && it.length > scheme.length + 3) { "public client redirect URI must be absolute" }
                scheme != "http" || !httpsIssuer
            }
    }
}
