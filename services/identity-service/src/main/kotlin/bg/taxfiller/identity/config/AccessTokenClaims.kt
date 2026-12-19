package bg.taxfiller.identity.config

import bg.taxfiller.identity.model.AccountTier
import bg.taxfiller.identity.model.StaffRoles
import bg.taxfiller.identity.repository.AccountTierRepository
import bg.taxfiller.identity.repository.UserRepository
import bg.taxfiller.identity.service.FirmService
import bg.taxfiller.identity.service.WorkspaceService
import bg.taxfiller.security.Scopes
import bg.taxfiller.security.TokenClaims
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
 * people the roles, the account `tier` (AC02), session id and `amr`, and for a member of a firm (AX04) the active firm `ws` and the roles held in
 * it `ws_roles`, while that membership is active (with flag `identity.own_workspace_claim`, an accountant without one gets
 * their own workspace as `ws`, AC03); a portal contact gets the firm and only `contact`, while their portal
 * access is active (every refresh recomputes them, so a switch or a deactivation shows on the next refresh). Tokens of the admin client are refused for anyone who
 * is not staff or did not use a second factor, whatever happened earlier in the flow, and for a Google sign-in; `amr` starts with
 * `pwd` after a password and `fed` after Google (GS06).
 */
class AccessTokenClaims(
    private val props: IdentityProperties,
    private val users: UserRepository,
    private val firms: FirmService,
    private val tiers: AccountTierRepository,
    private val workspaces: WorkspaceService,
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

    /** The admin client needs staff with a second factor, and never through Google. */
    private fun adminClientRefused(
        adminClient: Boolean,
        staff: Boolean,
        usedSecondFactor: Boolean,
        viaGoogle: Boolean,
    ): Boolean = adminClient && (!staff || !usedSecondFactor || viaGoogle)

    /**
     * A machine token: no roles, and when no scope was asked for it carries the client's registered scopes (such as flags:read).
     * P06: `aud` is only the service its scopes are for (`Scopes.SERVICE_AUDIENCES`), never the people's audience, so a
     * service token is refused by every other service; a scope with no target leaves an audience no service accepts.
     */
    private fun forService(context: JwtEncodingContext) {
        context.claims.claim("roles", emptyList<String>())
        val scopes = context.authorizedScopes.ifEmpty { context.registeredClient.scopes }
        if (context.authorizedScopes.isEmpty()) context.claims.claim("scope", scopes.sorted())
        val targets = scopes.mapNotNull { Scopes.SERVICE_AUDIENCES[it] }.distinct().sorted()
        context.claims.audience(targets.ifEmpty { listOf(NO_SERVICE) })
    }

    private companion object {
        /** The audience of a machine token whose scopes name no service: accepted by none. */
        const val NO_SERVICE = "taxfiller-no-service"
    }

    private fun forUser(context: JwtEncodingContext) {
        val authentication = context.getPrincipal<Authentication>()
        val userId = UUID.fromString(authentication.name)
        val roles = users.roles(userId)
        val usedSecondFactor = authentication.authorities.any { it.authority == MfaLoginSession.FACTOR_OTP }
        val viaGoogle = AccountAuthentications.viaGoogle(authentication)
        val staff = StaffRoles.hasAny(roles)
        // the admin client needs staff with a second factor; staff never sign in through Google, whatever the client (A-GS-3)
        val adminClient = context.registeredClient.clientId == props.clients.admin.id
        if (adminClientRefused(adminClient, staff, usedSecondFactor, viaGoogle) || (viaGoogle && staff)) {
            throw OAuth2AuthenticationException(OAuth2Error(OAuth2ErrorCodes.ACCESS_DENIED, "Not allowed for this client", null))
        }
        context.claims.claim("roles", roles.map { it.name }.sorted())
        context.claims.claim(AccountTier.CLAIM, tiers.tierOf(userId).code)
        // `fed`: signed in through an outside provider (Google) instead of a password
        val first = if (viaGoogle) "fed" else "pwd"
        context.claims.claim("amr", if (usedSecondFactor) listOf(first, "otp", "mfa") else listOf(first))
        context.authorization?.id?.let { context.claims.claim("sid", it) }
        val firm = firms.activeWorkspace(userId)
        if (firm != null) {
            context.claims.claim(TokenClaims.WS, firm.firmId.toString())
            context.claims.claim(TokenClaims.WS_ROLES, firm.roles.sorted())
        } else {
            // AC03: an accountant's own workspace, behind identity.own_workspace_claim; no ws_roles, so nothing reads it as a firm role
            workspaces.ownClaim(userId)?.let { context.claims.claim(TokenClaims.WS, it.toString()) }
        }
    }
}

@Configuration
class TokenClaimsConfig {
    @Bean
    fun tokenCustomizer(
        props: IdentityProperties,
        users: UserRepository,
        firms: FirmService,
        tiers: AccountTierRepository,
        workspaces: WorkspaceService,
    ): OAuth2TokenCustomizer<JwtEncodingContext> = AccessTokenClaims(props, users, firms, tiers, workspaces)
}
