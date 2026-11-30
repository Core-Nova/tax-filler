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

/** The OAuth clients: the BFF (confidential; also token exchange), the admin panel (confidential, staff only), the mobile app (public) and the BFF's machine client. */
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
            machineClient(encoder),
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

    // the mobile app cannot keep a secret: a public client protected by PKCE
    private fun publicUserClient(): RegisteredClient =
        RegisteredClient
            .withId("client-mobile")
            .clientId(props.clients.mobile.id)
            .clientAuthenticationMethod(ClientAuthenticationMethod.NONE)
            .authorizationGrantType(AuthorizationGrantType.AUTHORIZATION_CODE)
            .authorizationGrantType(AuthorizationGrantType.REFRESH_TOKEN)
            .redirectUris { it.addAll(props.clients.mobile.redirectUris) }
            .scope(OidcScopes.OPENID)
            .scope(OidcScopes.PROFILE)
            .tokenSettings(tokens())
            .clientSettings(pkceRequired())
            .build()

    /** The BFF fetching its own token to read the flag snapshot: no user, one scope, nothing else can be requested. */
    private fun machineClient(encoder: PasswordEncoder): RegisteredClient =
        RegisteredClient
            .withId("client-bff-service")
            .clientId(props.clients.bffService.id)
            .clientSecret(encoder.encode(requireNotNull(props.clients.bffService.secret) { "bff-service client secret missing" }))
            .clientAuthenticationMethod(ClientAuthenticationMethod.CLIENT_SECRET_BASIC)
            .authorizationGrantType(AuthorizationGrantType.CLIENT_CREDENTIALS)
            .scope(Scopes.FLAGS_READ)
            .tokenSettings(tokens())
            .build()
}
