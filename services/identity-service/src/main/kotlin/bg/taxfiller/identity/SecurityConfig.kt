package bg.taxfiller.identity

import bg.taxfiller.identity.config.AdminClientGuardFilter
import bg.taxfiller.identity.config.BrowserSessionGuards
import bg.taxfiller.identity.config.DelegationExchangeConverter
import bg.taxfiller.identity.config.DelegationExchangeProvider
import bg.taxfiller.identity.config.GoogleGateFilter
import bg.taxfiller.identity.config.GoogleLogin
import bg.taxfiller.identity.config.LoginFailureRedirect
import bg.taxfiller.identity.config.MfaAuthenticationSuccessHandler
import bg.taxfiller.identity.config.MfaGateFilter
import bg.taxfiller.identity.config.MfaLoginSession
import bg.taxfiller.identity.config.PublicClientRequestConverter
import bg.taxfiller.identity.config.PublicClientRequestProvider
import bg.taxfiller.identity.config.SecurityHeaders
import bg.taxfiller.identity.config.TokenExchangeTools
import bg.taxfiller.identity.event.UserEventRecorder
import bg.taxfiller.messaging.LoginFailureReason
import bg.taxfiller.web.VERSION_PATH
import com.nimbusds.jose.jwk.source.JWKSource
import com.nimbusds.jose.proc.SecurityContext
import org.slf4j.LoggerFactory
import org.springframework.context.ApplicationContext
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.context.event.EventListener
import org.springframework.core.annotation.Order
import org.springframework.http.HttpMethod
import org.springframework.http.MediaType
import org.springframework.security.authentication.DisabledException
import org.springframework.security.authentication.LockedException
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken
import org.springframework.security.authentication.dao.DaoAuthenticationProvider
import org.springframework.security.authentication.event.AuthenticationFailureBadCredentialsEvent
import org.springframework.security.authentication.event.AuthenticationFailureDisabledEvent
import org.springframework.security.authentication.event.AuthenticationFailureLockedEvent
import org.springframework.security.authentication.event.AuthenticationSuccessEvent
import org.springframework.security.config.Customizer
import org.springframework.security.config.annotation.web.builders.HttpSecurity
import org.springframework.security.core.authority.SimpleGrantedAuthority
import org.springframework.security.core.userdetails.User
import org.springframework.security.core.userdetails.UserDetails
import org.springframework.security.core.userdetails.UserDetailsChecker
import org.springframework.security.core.userdetails.UserDetailsService
import org.springframework.security.core.userdetails.UsernameNotFoundException
import org.springframework.security.crypto.argon2.Argon2PasswordEncoder
import org.springframework.security.crypto.password.PasswordEncoder
import org.springframework.security.oauth2.client.web.OAuth2AuthorizationRequestRedirectFilter
import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator
import org.springframework.security.oauth2.core.OAuth2Error
import org.springframework.security.oauth2.core.OAuth2TokenValidator
import org.springframework.security.oauth2.core.OAuth2TokenValidatorResult
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.security.oauth2.jwt.JwtDecoder
import org.springframework.security.oauth2.jwt.JwtValidators
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder
import org.springframework.security.oauth2.server.authorization.client.RegisteredClientRepository
import org.springframework.security.oauth2.server.authorization.config.annotation.web.configuration.OAuth2AuthorizationServerConfiguration
import org.springframework.security.oauth2.server.authorization.config.annotation.web.configurers.OAuth2AuthorizationServerConfigurer
import org.springframework.security.oauth2.server.authorization.settings.AuthorizationServerSettings
import org.springframework.security.web.SecurityFilterChain
import org.springframework.security.web.access.intercept.AuthorizationFilter
import org.springframework.security.web.authentication.LoginUrlAuthenticationEntryPoint
import org.springframework.security.web.authentication.preauth.AbstractPreAuthenticatedProcessingFilter
import org.springframework.security.web.context.SecurityContextHolderFilter
import org.springframework.security.web.util.matcher.MediaTypeRequestMatcher
import org.springframework.security.web.util.matcher.RequestMatcher
import org.springframework.stereotype.Component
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
        exchangeTools: TokenExchangeTools,
        browserSessions: BrowserSessionGuards,
    ): SecurityFilterChain {
        // built here, not a bean: a lone AuthenticationProvider bean would take over the sign-in form's authentication
        val exchangeProvider = DelegationExchangeProvider(exchangeTools, props)
        OAuth2AuthorizationServerConfiguration.applyDefaultSecurity(http)
        http
            .getConfigurer(OAuth2AuthorizationServerConfigurer::class.java)
            .oidc(Customizer.withDefaults())
            // the delegation token exchange (RFC 8693, PV10): our converter and provider come before the built-in ones
            .tokenEndpoint { it.accessTokenRequestConverter(DelegationExchangeConverter()).authenticationProvider(exchangeProvider) }
            // single sign-on: identity's browser session lives on; the response records which session (sid) it handed a code
            // for, so that ending that session ("Sign out") ends this browser session too (BrowserSessionGuardFilter)
            .authorizationEndpoint { it.authorizationResponseHandler(browserSessions.responseHandler()) }
            // the phone app (public client, G10) names itself by client_id on a refresh and at revocation; ours go first
            .clientAuthentication {
                it
                    .authenticationConverter(PublicClientRequestConverter(authorizationServerSettings().tokenRevocationEndpoint))
                    .authenticationProvider(PublicClientRequestProvider(registeredClients(http)))
            }
        http
            .exceptionHandling {
                it.defaultAuthenticationEntryPointFor(
                    LoginUrlAuthenticationEntryPoint("/login"),
                    MediaTypeRequestMatcher(MediaType.TEXT_HTML),
                )
            }.oauth2ResourceServer { it.jwt(Customizer.withDefaults()) }
            .headers { SecurityHeaders.apply(it, https) }
            .cors { it.disable() }
            // an identity browser session whose sign-in was ended (sign out, sign out everywhere, lock, deletion) is dropped
            .addFilterBefore(browserSessions.filter(), SecurityContextHolderFilter::class.java)
            // a session that still owes its second factor, and people without a staff role asking for the admin client, stop here
            // the authorize endpoint filter sits right after AbstractPreAuthenticatedProcessingFilter and answers before
            // AuthorizationFilter runs, so both checks go in front of it
            .addFilterBefore(MfaGateFilter(mfa), AbstractPreAuthenticatedProcessingFilter::class.java)
            .addFilterBefore(AdminClientGuardFilter(props.clients.admin, users), AbstractPreAuthenticatedProcessingFilter::class.java)
        return http.build()
    }

    // read from the context, not a parameter: the client list needs this configuration's password encoder
    private fun registeredClients(http: HttpSecurity): RegisteredClientRepository =
        http.getSharedObject(ApplicationContext::class.java).getBean(RegisteredClientRepository::class.java)

    /** Sign-in form, sign-in with Google and the account API. */
    @Bean
    @Order(2)
    fun applicationChain(
        http: HttpSecurity,
        mfa: MfaLoginSession,
        onPasswordAccepted: MfaAuthenticationSuccessHandler,
        google: GoogleLogin,
        browserSessions: BrowserSessionGuards,
    ): SecurityFilterChain {
        http
            .addFilterBefore(browserSessions.filter(), SecurityContextHolderFilter::class.java)
            // every sign-in gets a new session id (Spring's default) and a sign-in mark the guard filter reads
            .sessionManagement { it.sessionAuthenticationStrategy(browserSessions.stampStrategy()) }
            .addFilterBefore(MfaGateFilter(mfa), AuthorizationFilter::class.java)
            // the Google paths are 404 while the flag is off or no client id is set (GS04), before Spring's OAuth2 filters see them
            .addFilterBefore(google.gate, OAuth2AuthorizationRequestRedirectFilter::class.java)
            .oauth2Login { google.configure(it) }
            .authorizeHttpRequests {
                it
                    .requestMatchers(
                        HttpMethod.POST,
                        "/v1/users",
                        "/v1/users/verify",
                        "/v1/password-reset/requests",
                        "/v1/password-reset/confirm",
                        "/v1/client-claims/accept",
                        "/v1/approval-links/open",
                        "/v1/approval-links/code",
                        "/v1/approval-links/verify",
                    ).permitAll()
                    .requestMatchers("/actuator/health/**", "/actuator/info", "/error", VERSION_PATH)
                    .permitAll()
                    // the identity-owned pages (D20): sign-in form, sign-out confirmation, their stylesheet and font
                    .requestMatchers(HttpMethod.GET, "/login", "/logout", "/assets/**")
                    .permitAll()
                    // GS05: the terms page of a Google sign-up; its only state is the interim one in this session
                    .requestMatchers(GoogleGateFilter.PAGES + "/terms", GoogleGateFilter.PAGES + "/terms/cancel")
                    .permitAll()
                    // the re-authentication step before deleting an account without a password: its ticket and the Google
                    // account linked to that ticket's account are the proof, so it needs no identity session
                    .requestMatchers(GoogleGateFilter.PAGES + "/confirm")
                    .permitAll()
                    .anyRequest()
                    .authenticated()
            }.formLogin { it.loginPage("/login").successHandler(onPasswordAccepted).failureHandler(LoginFailureRedirect()) }
            .oauth2ResourceServer { it.jwt(Customizer.withDefaults()) }
            // the public JSON endpoints and calls with a bearer token carry no session cookie, so there is nothing for CSRF to protect
            .csrf {
                it
                    .ignoringRequestMatchers(
                        "/v1/users",
                        "/v1/users/verify",
                        "/v1/password-reset/requests",
                        "/v1/password-reset/confirm",
                        "/v1/client-claims/accept",
                        "/v1/approval-links/open",
                        "/v1/approval-links/code",
                        "/v1/approval-links/verify",
                    ).ignoringRequestMatchers(bearerRequests)
            }.headers { SecurityHeaders.apply(it, https) }
            // no CORS at all: browsers only navigate here, the BFF calls identity server to server (see SKILL.md)
            .cors { it.disable() }
        return http.build()
    }

    @Bean
    fun passwordEncoder(): PasswordEncoder = Argon2PasswordEncoder.defaultsForSpringSecurity_v5_8()

    /**
     * The sign-in form's password check. The account state (lock, unverified address) is checked only after the password,
     * so every account pays one Argon2 check (an unknown address pays one against a dummy hash, Spring's own mitigation)
     * and a wrong password on a locked or unverified account is answered exactly like one on an unknown address.
     */
    @Bean
    fun passwordSignIn(
        accounts: DatabaseUserDetailsService,
        encoder: PasswordEncoder,
    ): DaoAuthenticationProvider =
        DaoAuthenticationProvider(encoder).apply {
            setUserDetailsService(accounts)
            setPreAuthenticationChecks(NO_CHECKS_BEFORE_PASSWORD)
            setPostAuthenticationChecks(AccountStateAfterPassword())
        }

    private companion object {
        val NO_CHECKS_BEFORE_PASSWORD = UserDetailsChecker { }
    }

    // the signing keys and the JWKS source live in SigningKeyConfig (persisted, rotated, D08)

    @Bean
    fun jwtDecoder(jwkSource: JWKSource<SecurityContext>): JwtDecoder {
        val decoder = OAuth2AuthorizationServerConfiguration.jwtDecoder(jwkSource) as NimbusJwtDecoder
        // AC07: an approval token (its own audience, for filing-service) is never a bearer token here; P06: nor is a
        // machine token fetched for another service (only the people's audience and identity-service's own are accepted)
        decoder.setJwtValidator(
            DelegatingOAuth2TokenValidator(
                JwtValidators.createDefault(),
                ApprovalAudienceRefused(props.approvalLinks.audience),
                AudienceRequired(setOf(props.audience, OWN_AUDIENCE)),
            ),
        )
        return decoder
    }

    @Bean
    fun authorizationServerSettings(): AuthorizationServerSettings = AuthorizationServerSettings.builder().issuer(props.issuer).build()
}

/**
 * Runs after the password matched: a locked account, then an unverified one, is refused. The sign-in page words a lock
 * like a wrong password ([LoginFailureRedirect]); only the unverified hint is shown, to someone who knows the password.
 */
class AccountStateAfterPassword : UserDetailsChecker {
    override fun check(user: UserDetails) {
        if (!user.isAccountNonLocked) throw LockedException("locked")
        if (!user.isEnabled) throw DisabledException("unverified")
    }
}

/**
 * Looks an account up by the email typed into the sign-in form. The principal name is the user id,
 * never the email, so tokens carry an id as subject. An account without a password (made through Google) gets an
 * Argon2 hash of a random secret instead of its marker, so it costs the same check as any other and nothing matches it.
 */
@Component
class DatabaseUserDetailsService(
    private val users: UserRepository,
    private val encoder: PasswordEncoder,
) : UserDetailsService {
    private val unusableHash by lazy { encoder.encode(UUID.randomUUID().toString()) }

    override fun loadUserByUsername(username: String): UserDetails {
        val user = users.findByEmail(username.trim()) ?: throw UsernameNotFoundException("unknown account")
        val locked = user.isLocked(Instant.now())
        return User
            .withUsername(user.id.toString())
            .password(if (user.hasPassword) user.passwordHash else unusableHash)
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
        // a wrong password during a lock does not stretch it: the lock runs 15 minutes from the fifth failure
        if (user != null && !user.isLocked(Instant.now())) users.recordFailedLogin(user.id, MAX_FAILURES, LOCK_FOR)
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

    /**
     * Only an accepted password of the sign-in form clears the count. Every call with a bearer token (JWT, the BFF's calls),
     * every client authentication at the token endpoint and every Google sign-in publishes this event too; letting them clear
     * it would lift a lock with the owner's next API call, and make the five wrong deletion confirmations never add up.
     */
    @EventListener
    fun onSuccess(event: AuthenticationSuccessEvent) {
        if (event.authentication !is UsernamePasswordAuthenticationToken) return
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

/** Accepts only a token whose `aud` names one of [accepted] (P06: a machine token for another service is refused). */
class AudienceRequired(
    private val accepted: Set<String>,
) : OAuth2TokenValidator<Jwt> {
    override fun validate(token: Jwt): OAuth2TokenValidatorResult =
        if (token.audience.orEmpty().any { it in accepted }) {
            OAuth2TokenValidatorResult.success()
        } else {
            OAuth2TokenValidatorResult.failure(OAuth2Error("invalid_token", "This token is not for this service", null))
        }
}

/** identity-service's own audience: the `aud` of a machine token fetched for it (scope contact-points:read, P06). */
const val OWN_AUDIENCE = "identity-service"

/** Refuses a token whose audience is [audience] (AC07: the approval token is for filing-service only). */
class ApprovalAudienceRefused(
    private val audience: String,
) : OAuth2TokenValidator<Jwt> {
    override fun validate(token: Jwt): OAuth2TokenValidatorResult =
        if (audience in token.audience.orEmpty()) {
            OAuth2TokenValidatorResult.failure(OAuth2Error("invalid_token", "This token is not for this service", null))
        } else {
            OAuth2TokenValidatorResult.success()
        }
}
