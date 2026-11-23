package bg.taxfiller.identity

import bg.taxfiller.identity.config.AdminClientGuardFilter
import bg.taxfiller.identity.config.MfaAuthenticationSuccessHandler
import bg.taxfiller.identity.config.MfaGateFilter
import bg.taxfiller.identity.config.MfaLoginSession
import bg.taxfiller.identity.config.SecurityHeaders
import bg.taxfiller.identity.event.UserEventRecorder
import bg.taxfiller.messaging.LoginFailureReason
import com.nimbusds.jose.jwk.JWKSet
import com.nimbusds.jose.jwk.RSAKey
import com.nimbusds.jose.jwk.source.ImmutableJWKSet
import com.nimbusds.jose.jwk.source.JWKSource
import com.nimbusds.jose.proc.SecurityContext
import org.slf4j.LoggerFactory
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.context.event.EventListener
import org.springframework.core.annotation.Order
import org.springframework.http.HttpMethod
import org.springframework.http.MediaType
import org.springframework.security.authentication.event.AuthenticationFailureBadCredentialsEvent
import org.springframework.security.authentication.event.AuthenticationFailureDisabledEvent
import org.springframework.security.authentication.event.AuthenticationFailureLockedEvent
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
import org.springframework.security.oauth2.jwt.JwtDecoder
import org.springframework.security.oauth2.server.authorization.config.annotation.web.configuration.OAuth2AuthorizationServerConfiguration
import org.springframework.security.oauth2.server.authorization.config.annotation.web.configurers.OAuth2AuthorizationServerConfigurer
import org.springframework.security.oauth2.server.authorization.settings.AuthorizationServerSettings
import org.springframework.security.web.SecurityFilterChain
import org.springframework.security.web.access.intercept.AuthorizationFilter
import org.springframework.security.web.authentication.LoginUrlAuthenticationEntryPoint
import org.springframework.security.web.authentication.preauth.AbstractPreAuthenticatedProcessingFilter
import org.springframework.security.web.util.matcher.MediaTypeRequestMatcher
import org.springframework.security.web.util.matcher.RequestMatcher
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
    private val https = props.issuer.startsWith("https://")
    private val bearerRequests = RequestMatcher { it.getHeader("Authorization")?.startsWith("Bearer ", ignoreCase = true) == true }

    /** OpenID Connect endpoints: authorize, token, keys, discovery, userinfo. */
    @Bean
    @Order(1)
    fun authorizationServerChain(
        http: HttpSecurity,
        mfa: MfaLoginSession,
        users: UserRepository,
    ): SecurityFilterChain {
        OAuth2AuthorizationServerConfiguration.applyDefaultSecurity(http)
        http.getConfigurer(OAuth2AuthorizationServerConfigurer::class.java).oidc(Customizer.withDefaults())
        http
            .exceptionHandling {
                it.defaultAuthenticationEntryPointFor(
                    LoginUrlAuthenticationEntryPoint("/login"),
                    MediaTypeRequestMatcher(MediaType.TEXT_HTML),
                )
            }.oauth2ResourceServer { it.jwt(Customizer.withDefaults()) }
            .headers { SecurityHeaders.apply(it, https) }
            .cors { it.disable() }
            // a session that still owes its second factor, and people without a staff role asking for the admin client, stop here
            // the authorize endpoint filter sits right after AbstractPreAuthenticatedProcessingFilter and answers before
            // AuthorizationFilter runs, so both checks go in front of it
            .addFilterBefore(MfaGateFilter(mfa), AbstractPreAuthenticatedProcessingFilter::class.java)
            .addFilterBefore(AdminClientGuardFilter(props.clients.admin, users), AbstractPreAuthenticatedProcessingFilter::class.java)
        return http.build()
    }

    /** Sign-in form and the account API. */
    @Bean
    @Order(2)
    fun applicationChain(
        http: HttpSecurity,
        mfa: MfaLoginSession,
        onPasswordAccepted: MfaAuthenticationSuccessHandler,
    ): SecurityFilterChain {
        http
            .addFilterBefore(MfaGateFilter(mfa), AuthorizationFilter::class.java)
            .authorizeHttpRequests {
                it
                    .requestMatchers(HttpMethod.POST, "/users", "/users/verify", "/password-reset/requests", "/password-reset/confirm")
                    .permitAll()
                    .requestMatchers("/actuator/health/**", "/actuator/info", "/error")
                    .permitAll()
                    .anyRequest()
                    .authenticated()
            }.formLogin { it.successHandler(onPasswordAccepted) }
            .oauth2ResourceServer { it.jwt(Customizer.withDefaults()) }
            // the public JSON endpoints and calls with a bearer token carry no session cookie, so there is nothing for CSRF to protect
            .csrf {
                it
                    .ignoringRequestMatchers("/users", "/users/verify", "/password-reset/requests", "/password-reset/confirm")
                    .ignoringRequestMatchers(bearerRequests)
            }.headers { SecurityHeaders.apply(it, https) }
            // no CORS at all: browsers only navigate here, the BFF calls identity server to server (see SKILL.md)
            .cors { it.disable() }
        return http.build()
    }

    @Bean
    fun passwordEncoder(): PasswordEncoder = Argon2PasswordEncoder.defaultsForSpringSecurity_v5_8()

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

/**
 * Counts failed sign-ins per account and locks it for a while after too many, and announces each failure
 * (`user.login_failed`, outbox) with the account id when there is one and a reason code, never the typed address.
 */
@Component
class LoginAttemptListener(
    private val users: UserRepository,
    private val events: UserEventRecorder,
) {
    private val log = LoggerFactory.getLogger(LoginAttemptListener::class.java)

    @EventListener
    fun onFailure(event: AuthenticationFailureBadCredentialsEvent) {
        val typed = event.authentication.name ?: return
        val user = users.findByEmail(typed.trim())
        if (user != null) users.recordFailedLogin(user.id, MAX_FAILURES, LOCK_FOR)
        announce(user?.id, LoginFailureReason.BAD_CREDENTIALS)
    }

    @EventListener
    fun onLocked(event: AuthenticationFailureLockedEvent) {
        announce(
            event.authentication.name
                ?.let { users.findByEmail(it.trim()) }
                ?.id,
            LoginFailureReason.LOCKED,
        )
    }

    @EventListener
    fun onUnverified(event: AuthenticationFailureDisabledEvent) {
        announce(
            event.authentication.name
                ?.let { users.findByEmail(it.trim()) }
                ?.id,
            LoginFailureReason.UNVERIFIED,
        )
    }

    @EventListener
    fun onSuccess(event: AuthenticationSuccessEvent) {
        val id = runCatching { UUID.fromString(event.authentication.name) }.getOrNull() ?: return
        users.resetFailedLogins(id)
    }

    /** A lost announcement must not turn a failed sign-in into a server error. */
    private fun announce(
        userId: UUID?,
        reason: String,
    ) {
        try {
            events.loginFailed(userId, reason)
        } catch (e: Exception) {
            log.warn("login.failed not recorded reason={} error={}", reason, e.javaClass.simpleName)
        }
    }

    companion object {
        const val MAX_FAILURES = 5
        val LOCK_FOR: Duration = Duration.ofMinutes(15)
    }
}
