package bg.taxfiller.identity.config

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

/**
 * The OAuth clients: the BFF (confidential; also token exchange), the admin panel (confidential, staff only), the mobile app
 * (public) and one machine client each for the BFF, notification-service, filing-service, conversation-service,
 * document-service, practice-service and work-service. A machine client may hold several scopes, but each token asks for
 * one, and its tokens name only the service that scope is for (`aud`, P06; contracts/service-calls.yaml).
 * conversation-service's client (AF14), document-service's (flag snapshot), practice-service's (AF56, sign-ups) and
 * work-service's (AF58, required documents) are registered only once their secret is set.
 */
@Configuration
class ClientsConfig(
    private val props: IdentityProperties,
) {
    @Bean
    fun registeredClientRepository(encoder: PasswordEncoder): RegisteredClientRepository =
        InMemoryRegisteredClientRepository(
            listOfNotNull(
                confidentialUserClient("client-bff", props.clients.bff, encoder, exchangesTokens = true),
                confidentialUserClient("client-admin", props.clients.admin, encoder),
                publicUserClient(),
                machineClient("client-bff-service", props.clients.bffService, listOf(Scopes.FLAGS_READ), encoder),
                serviceClient(
                    "client-notification-service",
                    props.clients.notificationService,
                    listOf(Scopes.CONTACT_POINTS_READ),
                    encoder,
                    "NOTIFICATION_SERVICE_CLIENT_SECRET",
                ),
                serviceClient(
                    "client-filing-service",
                    props.clients.filingService,
                    listOf(Scopes.DEADLINES_READ, Scopes.PLAN_PERFORMANCE_WRITE, Scopes.DOCUMENTS_RULES),
                    encoder,
                    "FILING_SERVICE_CLIENT_SECRET",
                ),
                // AF14: only once its secret is set (CONVERSATION_SERVICE_CLIENT_SECRET), so environments without it start as before
                optionalServiceClient(
                    "client-conversation-service",
                    props.clients.conversationService,
                    listOf(Scopes.CONTACTS_MATCH, Scopes.FILES_INGEST),
                    encoder,
                    "CONVERSATION_SERVICE_CLIENT_SECRET",
                ),
                // document-service reads admin-service's flag snapshot; only once DOCUMENT_SERVICE_CLIENT_SECRET is set
                optionalServiceClient(
                    "client-document-service",
                    props.clients.documentService,
                    listOf(Scopes.FLAGS_READ),
                    encoder,
                    "DOCUMENT_SERVICE_CLIENT_SECRET",
                ),
                // AF56: practice-service reads a self sign-up from a firm's page; only once PRACTICE_SERVICE_CLIENT_SECRET is set
                optionalServiceClient(
                    "client-practice-service",
                    props.clients.practiceService,
                    listOf(Scopes.SIGNUPS_READ),
                    encoder,
                    "PRACTICE_SERVICE_CLIENT_SECRET",
                ),
                // AF58: work-service reads a return's required documents from filing-service; AF59: tax-engine's deadlines for a job
                // made from an event; AF33: practice-service's filers of an entity before a job is filed. Only once
                // WORK_SERVICE_CLIENT_SECRET is set
                optionalServiceClient(
                    "client-work-service",
                    props.clients.workService,
                    listOf(Scopes.DOCUMENTS_REQUIRED, Scopes.DEADLINES_READ, Scopes.FILERS_READ),
                    encoder,
                    "WORK_SERVICE_CLIENT_SECRET",
                ),
            ),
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

    /** Like [serviceClient], but none at all while the client has no secret (a service whose feature is not set up yet). */
    private fun optionalServiceClient(
        registrationId: String,
        client: IdentityProperties.Client,
        scopes: List<String>,
        encoder: PasswordEncoder,
        secretVariable: String,
    ): RegisteredClient? =
        if (client.secret.isNullOrBlank()) null else serviceClient(registrationId, client, scopes, encoder, secretVariable)

    /**
     * A service's own machine client (notification-service asking where an account can be reached, filing-service reading
     * deadlines): that scope and nothing else. The development secrets are public, so like the other development keys
     * they stop the start behind an https issuer.
     */
    private fun serviceClient(
        registrationId: String,
        client: IdentityProperties.Client,
        scopes: List<String>,
        encoder: PasswordEncoder,
        secretVariable: String,
    ): RegisteredClient {
        check(!(props.issuer.startsWith("https://") && client.secret.orEmpty().startsWith(DEV_SECRET_PREFIX))) {
            "$secretVariable must be set when the issuer is https"
        }
        return machineClient(registrationId, client, scopes, encoder)
    }

    /** A service fetching its own token (client credentials): no user, only its registered scopes (each token asks for one), nothing else can be requested. */
    private fun machineClient(
        registrationId: String,
        client: IdentityProperties.Client,
        scopes: List<String>,
        encoder: PasswordEncoder,
    ): RegisteredClient {
        val secret = client.secret
        require(!secret.isNullOrBlank()) { "${client.id} client secret missing" }
        scopes.forEach { require(it in Scopes.SERVICE_AUDIENCES) { "scope $it of ${client.id} names no target service" } }
        return RegisteredClient
            .withId(registrationId)
            .clientId(client.id)
            .clientSecret(encoder.encode(secret))
            .clientAuthenticationMethod(ClientAuthenticationMethod.CLIENT_SECRET_BASIC)
            .authorizationGrantType(AuthorizationGrantType.CLIENT_CREDENTIALS)
            .scopes { it.addAll(scopes) }
            .tokenSettings(tokens())
            .build()
    }

    companion object {
        /** The public development values of application.yml (`dev-notification-service-secret`, `dev-filing-service-secret`). */
        private const val DEV_SECRET_PREFIX = "dev-"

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
