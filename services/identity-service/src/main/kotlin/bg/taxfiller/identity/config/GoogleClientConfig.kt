package bg.taxfiller.identity.config

import bg.taxfiller.identity.model.FeatureFlags
import bg.taxfiller.identity.service.ExternalSignInAvailability
import jakarta.servlet.http.HttpServletRequest
import org.slf4j.LoggerFactory
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.core.ParameterizedTypeReference
import org.springframework.http.client.SimpleClientHttpRequestFactory
import org.springframework.http.converter.FormHttpMessageConverter
import org.springframework.security.config.annotation.web.builders.HttpSecurity
import org.springframework.security.config.annotation.web.configurers.oauth2.client.OAuth2LoginConfigurer
import org.springframework.security.oauth2.client.endpoint.OAuth2AccessTokenResponseClient
import org.springframework.security.oauth2.client.endpoint.OAuth2AuthorizationCodeGrantRequest
import org.springframework.security.oauth2.client.endpoint.RestClientAuthorizationCodeTokenResponseClient
import org.springframework.security.oauth2.client.http.OAuth2ErrorResponseErrorHandler
import org.springframework.security.oauth2.client.oidc.userinfo.OidcUserRequest
import org.springframework.security.oauth2.client.registration.ClientRegistration
import org.springframework.security.oauth2.client.registration.ClientRegistrationRepository
import org.springframework.security.oauth2.client.userinfo.OAuth2UserService
import org.springframework.security.oauth2.client.web.DefaultOAuth2AuthorizationRequestResolver
import org.springframework.security.oauth2.client.web.OAuth2AuthorizationRequestCustomizers
import org.springframework.security.oauth2.client.web.OAuth2AuthorizationRequestResolver
import org.springframework.security.oauth2.client.web.OAuth2AuthorizedClientRepository
import org.springframework.security.oauth2.core.AuthorizationGrantType
import org.springframework.security.oauth2.core.ClientAuthenticationMethod
import org.springframework.security.oauth2.core.OAuth2Error
import org.springframework.security.oauth2.core.OAuth2TokenValidator
import org.springframework.security.oauth2.core.OAuth2TokenValidatorResult
import org.springframework.security.oauth2.core.endpoint.OAuth2AuthorizationRequest
import org.springframework.security.oauth2.core.http.converter.OAuth2AccessTokenResponseHttpMessageConverter
import org.springframework.security.oauth2.core.oidc.user.DefaultOidcUser
import org.springframework.security.oauth2.core.oidc.user.OidcUser
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.security.oauth2.jwt.JwtDecoder
import org.springframework.security.oauth2.jwt.JwtDecoderFactory
import org.springframework.security.oauth2.jwt.JwtTimestampValidator
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder
import org.springframework.stereotype.Component
import org.springframework.web.client.RestClient
import org.springframework.web.client.RestTemplate
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.util.concurrent.ConcurrentHashMap

/** The endpoints of an OpenID provider, read from its discovery document. */
data class ProviderEndpoints(
    val issuer: String,
    val authorization: String,
    val token: String,
    val jwks: String,
)

/** Reads `<issuer>/.well-known/openid-configuration` and checks that it names the same issuer (mix-up defence). */
class OidcDiscovery(
    private val http: RestClient,
) {
    fun fetch(issuer: String): ProviderEndpoints {
        val doc =
            http
                .get()
                .uri("${issuer.trimEnd('/')}/.well-known/openid-configuration")
                .retrieve()
                .body(object : ParameterizedTypeReference<Map<String, Any?>>() {})
                ?: error("empty discovery document")
        val named = doc["issuer"]?.toString().orEmpty()
        check(named.trimEnd('/') == issuer.trimEnd('/')) { "discovery document names another issuer" }
        return ProviderEndpoints(
            issuer = named,
            authorization = doc["authorization_endpoint"]?.toString() ?: error("no authorization_endpoint"),
            token = doc["token_endpoint"]?.toString() ?: error("no token_endpoint"),
            jwks = doc["jwks_uri"]?.toString() ?: error("no jwks_uri"),
        )
    }
}

/**
 * The Google registration, built on first use from the provider's discovery document (so a provider that is down does not
 * stop identity's start) and kept for [REFRESH_AFTER]; a failed read is tried again after [RETRY_AFTER]. No client id: no
 * registration. Scopes `openid email` only (A-GS-4); the redirect URI is fixed on the issuer, never taken from the request.
 */
class GoogleClientRegistrations(
    private val settings: IdentityProperties.Google,
    private val redirectUri: String,
    private val discovery: OidcDiscovery,
    private val clock: Clock,
) : ClientRegistrationRepository {
    private val log = LoggerFactory.getLogger(GoogleClientRegistrations::class.java)

    @Volatile private var cached: ClientRegistration? = null

    @Volatile private var loadedAt: Instant = Instant.EPOCH

    @Volatile private var failedAt: Instant? = null

    override fun findByRegistrationId(registrationId: String?): ClientRegistration? {
        if (registrationId != REGISTRATION_ID || settings.clientId.isBlank()) return null
        val now = clock.instant()
        val current = cached
        if (current != null && now.isBefore(loadedAt.plus(REFRESH_AFTER))) return current
        return load(now) ?: current
    }

    @Synchronized
    private fun load(now: Instant): ClientRegistration? {
        val failed = failedAt
        if (failed != null && now.isBefore(failed.plus(RETRY_AFTER))) return null
        return try {
            val endpoints = discovery.fetch(settings.issuer)
            registration(endpoints).also {
                cached = it
                loadedAt = now
                failedAt = null
            }
        } catch (e: Exception) {
            failedAt = now
            log.warn("google discovery failed error={}", e.javaClass.simpleName)
            null
        }
    }

    private fun registration(endpoints: ProviderEndpoints): ClientRegistration =
        ClientRegistration
            .withRegistrationId(REGISTRATION_ID)
            .clientId(settings.clientId)
            .clientSecret(settings.clientSecret)
            .clientAuthenticationMethod(ClientAuthenticationMethod.CLIENT_SECRET_BASIC)
            .authorizationGrantType(AuthorizationGrantType.AUTHORIZATION_CODE)
            .redirectUri(redirectUri)
            .scope("openid", "email")
            .authorizationUri(endpoints.authorization)
            .tokenUri(endpoints.token)
            .jwkSetUri(endpoints.jwks)
            .issuerUri(settings.issuer)
            .userNameAttributeName("sub")
            .clientName("Google")
            .build()

    companion object {
        const val REGISTRATION_ID = "google"
        val REFRESH_AFTER: Duration = Duration.ofHours(24)
        val RETRY_AFTER: Duration = Duration.ofSeconds(30)
    }
}

/**
 * Checks what Spring's nonce check does not: `iss` is the configured issuer (Google also writes it without `https://`),
 * `aud` holds our client id, `azp` (when present) is our client id, and `exp` and `iat` are there.
 */
class IdTokenClaimsValidator(
    private val clientId: String,
    issuer: String,
) : OAuth2TokenValidator<Jwt> {
    private val issuers = acceptedIssuers(issuer)

    override fun validate(token: Jwt): OAuth2TokenValidatorResult {
        val iss = token.claims["iss"]?.toString()
        val problem =
            when {
                iss == null || iss.trimEnd('/') !in issuers -> "iss"
                clientId !in token.audience.orEmpty() -> "aud"
                token.claims["azp"]?.toString()?.let { it != clientId } == true -> "azp"
                token.expiresAt == null || token.issuedAt == null -> "exp"
                else -> null
            }
        return if (problem == null) {
            OAuth2TokenValidatorResult.success()
        } else {
            OAuth2TokenValidatorResult.failure(OAuth2Error("invalid_id_token", "The ID token claim $problem is not accepted", null))
        }
    }

    companion object {
        private const val GOOGLE = "https://accounts.google.com"

        /** Google's ID tokens carry `https://accounts.google.com` or `accounts.google.com` (Google's OpenID Connect guide). */
        fun acceptedIssuers(issuer: String): Set<String> {
            val configured = issuer.trimEnd('/')
            return if (configured == GOOGLE) setOf(GOOGLE, "accounts.google.com") else setOf(configured)
        }
    }
}

/** One decoder per JWKS address: signature (RS256) with the provider's published keys, then the claim checks. */
class IdTokenDecoders(
    private val rest: RestTemplate,
) : JwtDecoderFactory<ClientRegistration> {
    private val decoders = ConcurrentHashMap<String, JwtDecoder>()

    override fun createDecoder(context: ClientRegistration): JwtDecoder =
        decoders.computeIfAbsent("${context.providerDetails.jwkSetUri}|${context.clientId}") {
            NimbusJwtDecoder
                .withJwkSetUri(context.providerDetails.jwkSetUri)
                .restOperations(rest)
                .build()
                .apply {
                    setJwtValidator(
                        org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator(
                            JwtTimestampValidator(),
                            IdTokenClaimsValidator(context.clientId, context.providerDetails.issuerUri),
                        ),
                    )
                }
        }
}

/** Takes the person from the validated ID token only: no userinfo call, nothing beyond `sub` and the address (A-GS-4). */
class IdTokenOnlyUserService : OAuth2UserService<OidcUserRequest, OidcUser> {
    override fun loadUser(userRequest: OidcUserRequest): OidcUser = DefaultOidcUser(emptyList(), userRequest.idToken, "sub")
}

/** Google's tokens are never kept (A-GS-1): this repository forgets what it is given. */
class ForgetfulAuthorizedClientRepository : OAuth2AuthorizedClientRepository {
    override fun <T : org.springframework.security.oauth2.client.OAuth2AuthorizedClient> loadAuthorizedClient(
        clientRegistrationId: String?,
        principal: org.springframework.security.core.Authentication?,
        request: jakarta.servlet.http.HttpServletRequest?,
    ): T? = null

    override fun saveAuthorizedClient(
        authorizedClient: org.springframework.security.oauth2.client.OAuth2AuthorizedClient?,
        principal: org.springframework.security.core.Authentication?,
        request: jakarta.servlet.http.HttpServletRequest?,
        response: jakarta.servlet.http.HttpServletResponse?,
    ) = Unit

    override fun removeAuthorizedClient(
        clientRegistrationId: String?,
        principal: org.springframework.security.core.Authentication?,
        request: jakarta.servlet.http.HttpServletRequest?,
        response: jakarta.servlet.http.HttpServletResponse?,
    ) = Unit
}

/**
 * Asks Google to show its account chooser (`prompt=select_account`) when the start is a re-authentication from the account
 * page, so the person picks the Google account themselves instead of a silent pass through an open Google session. Google
 * has no `prompt=login`; whether it asks for the password again is Google's choice [verify]. Other starts are unchanged.
 */
class GoogleAuthorizationRequests(
    private val delegate: OAuth2AuthorizationRequestResolver,
) : OAuth2AuthorizationRequestResolver {
    override fun resolve(request: HttpServletRequest): OAuth2AuthorizationRequest? = adjust(request, delegate.resolve(request))

    override fun resolve(
        request: HttpServletRequest,
        clientRegistrationId: String?,
    ): OAuth2AuthorizationRequest? = adjust(request, delegate.resolve(request, clientRegistrationId))

    private fun adjust(
        request: HttpServletRequest,
        resolved: OAuth2AuthorizationRequest?,
    ): OAuth2AuthorizationRequest? {
        if (resolved == null || request.getParameter(GoogleGateFilter.PURPOSE) != GoogleGateFilter.PURPOSE_CONFIRM) return resolved
        return OAuth2AuthorizationRequest
            .from(resolved)
            .additionalParameters { it["prompt"] = "select_account" }
            .build()
    }
}

/** Wiring of identity-service as an OpenID Connect client of Google (GS04, ADR 0002). */
@Configuration
class GoogleClientConfig {
    @Bean
    fun googleClientRegistrations(
        props: IdentityProperties,
        flags: FeatureFlags,
        clock: Clock,
    ): GoogleClientRegistrations {
        checkSecret(props, flags)
        val discovery = OidcDiscovery(RestClient.builder().requestFactory(requestFactory(props.google)).build())
        return GoogleClientRegistrations(props.google, "${props.issuer.trimEnd('/')}$CALLBACK_PATH", discovery, clock)
    }

    @Bean
    fun idTokenDecoders(props: IdentityProperties): JwtDecoderFactory<ClientRegistration> =
        IdTokenDecoders(RestTemplate(requestFactory(props.google)))

    @Bean
    fun googleTokenResponseClient(props: IdentityProperties): OAuth2AccessTokenResponseClient<OAuth2AuthorizationCodeGrantRequest> {
        val rest =
            RestClient
                .builder()
                .requestFactory(requestFactory(props.google))
                .messageConverters {
                    it.clear()
                    it.add(FormHttpMessageConverter())
                    it.add(OAuth2AccessTokenResponseHttpMessageConverter())
                }.defaultStatusHandler(OAuth2ErrorResponseErrorHandler())
                .build()
        return RestClientAuthorizationCodeTokenResponseClient().apply { setRestClient(rest) }
    }

    @Bean
    fun forgetfulAuthorizedClientRepository(): OAuth2AuthorizedClientRepository = ForgetfulAuthorizedClientRepository()

    private fun requestFactory(google: IdentityProperties.Google) =
        SimpleClientHttpRequestFactory().apply {
            setConnectTimeout(google.connectTimeout)
            setReadTimeout(google.readTimeout)
        }

    /** Like the other secrets: with the flag on behind an https issuer, a missing client secret stops the start. */
    private fun checkSecret(
        props: IdentityProperties,
        flags: FeatureFlags,
    ) {
        val https = props.issuer.startsWith("https://")
        check(!(https && flags.enabled(FeatureFlags.GOOGLE_SIGN_IN) && props.google.clientSecret.isBlank())) {
            "GOOGLE_CLIENT_SECRET must be set when identity.google_sign_in is on and the issuer is https"
        }
    }

    companion object {
        const val CALLBACK_PATH = "/login/oauth2/code/google"
        const val START_PATH = "/oauth2/authorization/google"
    }
}

/** The Google sign-in pieces of the application filter chain (GS04): the door filter and the `oauth2Login` settings. */
@Suppress("LongParameterList") // wiring: every collaborator is a bean
@Component
class GoogleLogin(
    private val registrations: GoogleClientRegistrations,
    private val tokenClient: OAuth2AccessTokenResponseClient<OAuth2AuthorizationCodeGrantRequest>,
    private val authorizedClients: OAuth2AuthorizedClientRepository,
    private val onSuccess: GoogleSignInSuccessHandler,
    private val onFailure: GoogleSignInFailureHandler,
    gateParts: GoogleGateParts,
) {
    val gate =
        GoogleGateFilter(
            gateParts.availability,
            registrations,
            gateParts.session,
            gateParts.mfa,
            gateParts.adminClient,
            gateParts.redirects,
        )

    /** Code flow with PKCE (S256), state and nonce (Spring adds both for an `openid` request); Google's tokens are not kept. */
    fun configure(login: OAuth2LoginConfigurer<HttpSecurity>) {
        val resolver =
            DefaultOAuth2AuthorizationRequestResolver(registrations, AUTHORIZATION_BASE).apply {
                setAuthorizationRequestCustomizer(OAuth2AuthorizationRequestCustomizers.withPkce())
            }
        login
            .loginPage("/login")
            .clientRegistrationRepository(registrations)
            .authorizedClientRepository(authorizedClients)
            .authorizationEndpoint { it.authorizationRequestResolver(GoogleAuthorizationRequests(resolver)) }
            .tokenEndpoint { it.accessTokenResponseClient(tokenClient) }
            .userInfoEndpoint { it.oidcUserService(IdTokenOnlyUserService()) }
            .successHandler(onSuccess)
            .failureHandler(onFailure)
    }

    private companion object {
        const val AUTHORIZATION_BASE = "/oauth2/authorization"
    }
}

/** What the door filter reads besides the registration. */
@Component
class GoogleGateParts(
    val availability: ExternalSignInAvailability,
    val session: GoogleLoginSession,
    val mfa: MfaLoginSession,
    val adminClient: AdminClientRequest,
    val redirects: GoogleRedirects,
)
