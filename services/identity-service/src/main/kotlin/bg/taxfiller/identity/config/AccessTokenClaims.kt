package bg.taxfiller.identity.config

import bg.taxfiller.identity.IdentityProperties
import bg.taxfiller.identity.UserRepository
import bg.taxfiller.identity.model.StaffRoles
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.security.core.Authentication
import org.springframework.security.oauth2.core.AuthorizationGrantType
import org.springframework.security.oauth2.core.OAuth2AuthenticationException
import org.springframework.security.oauth2.core.OAuth2Error
import org.springframework.security.oauth2.core.OAuth2ErrorCodes
import org.springframework.security.oauth2.server.authorization.OAuth2TokenType
import org.springframework.security.oauth2.server.authorization.token.JwtEncodingContext
import org.springframework.security.oauth2.server.authorization.token.OAuth2TokenCustomizer
import java.util.UUID

/**
 * Adds what the other services need to an access token: audience, `azp` (the client), and for
 * people the roles, session id and `amr`. Tokens of the admin client are refused for anyone who
 * is not staff or did not use a second factor, whatever happened earlier in the flow.
 */
class AccessTokenClaims(
    private val props: IdentityProperties,
    private val users: UserRepository,
) : OAuth2TokenCustomizer<JwtEncodingContext> {
    override fun customize(context: JwtEncodingContext) {
        if (context.tokenType != OAuth2TokenType.ACCESS_TOKEN) return
        context.claims.audience(listOf(props.audience))
        context.claims.claim("azp", context.registeredClient.clientId)
        if (context.authorizationGrantType == AuthorizationGrantType.CLIENT_CREDENTIALS) {
            forService(context)
        } else {
            forUser(context)
        }
    }

    /** A machine token: no roles, and when no scope was asked for it carries the client's registered scopes (flags:read). */
    private fun forService(context: JwtEncodingContext) {
        context.claims.claim("roles", emptyList<String>())
        if (context.authorizedScopes.isEmpty()) context.claims.claim("scope", context.registeredClient.scopes.sorted())
    }

    private fun forUser(context: JwtEncodingContext) {
        val authentication = context.getPrincipal<Authentication>()
        val userId = UUID.fromString(authentication.name)
        val roles = users.roles(userId)
        val usedSecondFactor = authentication.authorities.any { it.authority == MfaLoginSession.FACTOR_OTP }
        if (context.registeredClient.clientId == props.clients.admin.id && (!StaffRoles.hasAny(roles) || !usedSecondFactor)) {
            throw OAuth2AuthenticationException(OAuth2Error(OAuth2ErrorCodes.ACCESS_DENIED, "Not allowed for this client", null))
        }
        context.claims.claim("roles", roles.map { it.name }.sorted())
        context.claims.claim("amr", if (usedSecondFactor) listOf("pwd", "otp", "mfa") else listOf("pwd"))
        context.authorization?.id?.let { context.claims.claim("sid", it) }
    }
}

@Configuration
class TokenClaimsConfig {
    @Bean
    fun tokenCustomizer(
        props: IdentityProperties,
        users: UserRepository,
    ): OAuth2TokenCustomizer<JwtEncodingContext> = AccessTokenClaims(props, users)
}
