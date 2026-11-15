package bg.taxfiller.identity

import com.nimbusds.jose.jwk.JWKSet
import com.nimbusds.jose.jwk.RSAKey
import com.nimbusds.jose.jwk.source.ImmutableJWKSet
import com.nimbusds.jose.jwk.source.JWKSource
import com.nimbusds.jose.proc.SecurityContext
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.context.event.EventListener
import org.springframework.core.annotation.Order
import org.springframework.http.HttpMethod
import org.springframework.http.MediaType
import org.springframework.security.authentication.event.AuthenticationFailureBadCredentialsEvent
import org.springframework.security.authentication.event.AuthenticationSuccessEvent
import org.springframework.security.config.Customizer
import org.springframework.security.config.annotation.web.builders.HttpSecurity
import org.springframework.security.core.authority.SimpleGrantedAuthority
import org.springframework.security.core.userdetails.User
import org.springframework.security.core.userdetails.UserDetails
import org.springframework.security.core.userdetails.UserDetailsService
import org.springframework.security.core.userdetails.UsernameNotFoundException
import org.springframework.security.crypto.argon2.Argon2PasswordEncoder
import org.springframework.security.crypto.password.PasswordEncoder
import org.springframework.security.oauth2.core.AuthorizationGrantType
import org.springframework.security.oauth2.core.ClientAuthenticationMethod
import org.springframework.security.oauth2.core.oidc.OidcScopes
import org.springframework.security.oauth2.jwt.JwtDecoder
import org.springframework.security.oauth2.server.authorization.OAuth2TokenType
import org.springframework.security.oauth2.server.authorization.client.InMemoryRegisteredClientRepository
import org.springframework.security.oauth2.server.authorization.client.RegisteredClient
import org.springframework.security.oauth2.server.authorization.client.RegisteredClientRepository
import org.springframework.security.oauth2.server.authorization.config.annotation.web.configuration.OAuth2AuthorizationServerConfiguration
import org.springframework.security.oauth2.server.authorization.config.annotation.web.configurers.OAuth2AuthorizationServerConfigurer
import org.springframework.security.oauth2.server.authorization.settings.AuthorizationServerSettings
import org.springframework.security.oauth2.server.authorization.settings.ClientSettings
import org.springframework.security.oauth2.server.authorization.settings.TokenSettings
import org.springframework.security.oauth2.server.authorization.token.JwtEncodingContext
import org.springframework.security.oauth2.server.authorization.token.OAuth2TokenCustomizer
import org.springframework.security.web.SecurityFilterChain
import org.springframework.security.web.authentication.LoginUrlAuthenticationEntryPoint
import org.springframework.security.web.util.matcher.MediaTypeRequestMatcher
import org.springframework.stereotype.Component
import java.security.KeyPairGenerator
import java.security.interfaces.RSAPrivateKey
import java.security.interfaces.RSAPublicKey
import java.time.Duration
import java.time.Instant
import java.util.UUID

@Configuration
class SecurityConfig(
    private val props: IdentityProperties,
) {
    /** OpenID Connect endpoints: authorize, token, keys, discovery, userinfo. */
    @Bean
    @Order(1)
    fun authorizationServerChain(http: HttpSecurity): SecurityFilterChain {
        OAuth2AuthorizationServerConfiguration.applyDefaultSecurity(http)
        http.getConfigurer(OAuth2AuthorizationServerConfigurer::class.java).oidc(Customizer.withDefaults())
        http
            .exceptionHandling {
                it.defaultAuthenticationEntryPointFor(
                    LoginUrlAuthenticationEntryPoint("/login"),
                    MediaTypeRequestMatcher(MediaType.TEXT_HTML),
                )
            }.oauth2ResourceServer { it.jwt(Customizer.withDefaults()) }
        return http.build()
    }

    /** Sign-in form and the account API. */
    @Bean
    @Order(2)
    fun applicationChain(http: HttpSecurity): SecurityFilterChain {
        http
            .authorizeHttpRequests {
                it
                    .requestMatchers(HttpMethod.POST, "/users", "/users/verify")
                    .permitAll()
                    .requestMatchers("/actuator/health/**", "/actuator/info", "/error")
                    .permitAll()
                    .anyRequest()
                    .authenticated()
            }.formLogin(Customizer.withDefaults())
            .oauth2ResourceServer { it.jwt(Customizer.withDefaults()) }
            // the two public JSON endpoints carry no session, so there is nothing for CSRF to protect
            .csrf { it.ignoringRequestMatchers("/users", "/users/verify") }
            .headers { h ->
                h.contentSecurityPolicy {
                    it.policyDirectives(
                        "default-src 'self'; frame-ancestors 'none'; form-action 'self' http://localhost:*",
                    )
                }
                h.referrerPolicy {
                    it.policy(
                        org.springframework.security.web.header.writers.ReferrerPolicyHeaderWriter.ReferrerPolicy.NO_REFERRER,
                    )
                }
            }
        return http.build()
    }

    @Bean
    fun passwordEncoder(): PasswordEncoder = Argon2PasswordEncoder.defaultsForSpringSecurity_v5_8()

    @Bean
    fun registeredClientRepository(encoder: PasswordEncoder): RegisteredClientRepository {
        val tokens =
            TokenSettings
                .builder()
                .accessTokenTimeToLive(Duration.ofMinutes(props.accessTokenMinutes))
                .refreshTokenTimeToLive(Duration.ofHours(props.refreshTokenHours))
                .reuseRefreshTokens(false) // rotate on every use
                .build()
        val clientSettings =
            ClientSettings
                .builder()
                .requireProofKey(true)
                .requireAuthorizationConsent(false)
                .build()

        val bff =
            RegisteredClient
                .withId("client-bff")
                .clientId(props.clients.bff.id)
                .clientSecret(encoder.encode(requireNotNull(props.clients.bff.secret) { "bff client secret missing" }))
                .clientAuthenticationMethod(ClientAuthenticationMethod.CLIENT_SECRET_BASIC)
                .authorizationGrantType(AuthorizationGrantType.AUTHORIZATION_CODE)
                .authorizationGrantType(AuthorizationGrantType.REFRESH_TOKEN)
                .redirectUris { it.addAll(props.clients.bff.redirectUris) }
                .scope(OidcScopes.OPENID)
                .scope(OidcScopes.PROFILE)
                .tokenSettings(tokens)
                .clientSettings(clientSettings)
                .build()

        // the mobile app cannot keep a secret: a public client protected by PKCE
        val mobile =
            RegisteredClient
                .withId("client-mobile")
                .clientId(props.clients.mobile.id)
                .clientAuthenticationMethod(ClientAuthenticationMethod.NONE)
                .authorizationGrantType(AuthorizationGrantType.AUTHORIZATION_CODE)
                .authorizationGrantType(AuthorizationGrantType.REFRESH_TOKEN)
                .redirectUris { it.addAll(props.clients.mobile.redirectUris) }
                .scope(OidcScopes.OPENID)
                .scope(OidcScopes.PROFILE)
                .tokenSettings(tokens)
                .clientSettings(clientSettings)
                .build()

        return InMemoryRegisteredClientRepository(bff, mobile)
    }

    /**
     * Signing key. Generated at start for now, so tokens do not survive a restart;
     * persisted keys with rotation are a later item (D08).
     */
    @Bean
    fun jwkSource(): JWKSource<SecurityContext> {
        val pair = KeyPairGenerator.getInstance("RSA").apply { initialize(2048) }.generateKeyPair()
        val key =
            RSAKey
                .Builder(pair.public as RSAPublicKey)
                .privateKey(pair.private as RSAPrivateKey)
                .keyID(UUID.randomUUID().toString())
                .build()
        return ImmutableJWKSet(JWKSet(key))
    }

    @Bean
    fun jwtDecoder(jwkSource: JWKSource<SecurityContext>): JwtDecoder = OAuth2AuthorizationServerConfiguration.jwtDecoder(jwkSource)

    @Bean
    fun authorizationServerSettings(): AuthorizationServerSettings = AuthorizationServerSettings.builder().issuer(props.issuer).build()

    /** Adds what the other services need to the access token: roles, audience, session id. */
    @Bean
    fun tokenCustomizer(users: UserRepository): OAuth2TokenCustomizer<JwtEncodingContext> =
        OAuth2TokenCustomizer { context ->
            if (context.tokenType == OAuth2TokenType.ACCESS_TOKEN) {
                val userId = UUID.fromString(context.getPrincipal<org.springframework.security.core.Authentication>().name)
                context.claims.audience(listOf(props.audience))
                context.claims.claim("roles", users.roles(userId).map { it.name }.sorted())
                context.authorization?.id?.let { context.claims.claim("sid", it) }
            }
        }
}

/**
 * Looks an account up by the email typed into the sign-in form. The principal name is the user id,
 * never the email, so tokens carry an id as subject.
 */
@Component
class DatabaseUserDetailsService(
    private val users: UserRepository,
) : UserDetailsService {
    override fun loadUserByUsername(username: String): UserDetails {
        val user = users.findByEmail(username.trim()) ?: throw UsernameNotFoundException("unknown account")
        val locked = user.status == "locked" || (user.lockedUntil?.isAfter(Instant.now()) ?: false)
        return User
            .withUsername(user.id.toString())
            .password(user.passwordHash)
            .disabled(!user.emailVerified)
            .accountLocked(locked)
            .authorities(users.roles(user.id).map { SimpleGrantedAuthority("ROLE_${it.name}") })
            .build()
    }
}

/** Counts failed sign-ins per account and locks it for a while after too many. */
@Component
class LoginAttemptListener(
    private val users: UserRepository,
) {
    @EventListener
    fun onFailure(event: AuthenticationFailureBadCredentialsEvent) {
        val typed = event.authentication.name ?: return
        val user = users.findByEmail(typed.trim()) ?: return
        users.recordFailedLogin(user.id, MAX_FAILURES, LOCK_FOR)
    }

    @EventListener
    fun onSuccess(event: AuthenticationSuccessEvent) {
        val id = runCatching { UUID.fromString(event.authentication.name) }.getOrNull() ?: return
        users.resetFailedLogins(id)
    }

    companion object {
        const val MAX_FAILURES = 5
        val LOCK_FOR: Duration = Duration.ofMinutes(15)
    }
}
