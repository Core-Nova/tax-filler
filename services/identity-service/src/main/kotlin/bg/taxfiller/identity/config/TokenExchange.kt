package bg.taxfiller.identity.config

import bg.taxfiller.identity.IdentityProperties
import bg.taxfiller.identity.model.AccountTier
import bg.taxfiller.identity.repository.AccountTierRepository
import bg.taxfiller.identity.service.DelegatedTokenService
import bg.taxfiller.identity.service.ExchangeOutcome
import bg.taxfiller.security.TokenClaims
import bg.taxfiller.security.authz.Subject
import bg.taxfiller.security.authz.Subjects
import jakarta.servlet.http.HttpServletRequest
import org.springframework.security.authentication.AuthenticationProvider
import org.springframework.security.core.Authentication
import org.springframework.security.core.context.SecurityContextHolder
import org.springframework.security.oauth2.core.AuthorizationGrantType
import org.springframework.security.oauth2.core.OAuth2AccessToken
import org.springframework.security.oauth2.core.OAuth2AuthenticationException
import org.springframework.security.oauth2.core.OAuth2Error
import org.springframework.security.oauth2.core.OAuth2ErrorCodes
import org.springframework.security.oauth2.jose.jws.SignatureAlgorithm
import org.springframework.security.oauth2.jwt.JwsHeader
import org.springframework.security.oauth2.jwt.JwtClaimsSet
import org.springframework.security.oauth2.jwt.JwtDecoder
import org.springframework.security.oauth2.jwt.JwtEncoder
import org.springframework.security.oauth2.jwt.JwtEncoderParameters
import org.springframework.security.oauth2.server.authorization.OAuth2AuthorizationService
import org.springframework.security.oauth2.server.authorization.OAuth2TokenType
import org.springframework.security.oauth2.server.authorization.authentication.OAuth2AccessTokenAuthenticationToken
import org.springframework.security.oauth2.server.authorization.authentication.OAuth2AuthorizationGrantAuthenticationToken
import org.springframework.security.oauth2.server.authorization.authentication.OAuth2ClientAuthenticationToken
import org.springframework.security.web.authentication.AuthenticationConverter
import java.time.Clock
import java.time.Duration
import java.util.UUID

/** RFC 8693 names used by the delegation exchange. */
object TokenExchangeParams {
    const val SUBJECT_TOKEN = "subject_token"
    const val SUBJECT_TOKEN_TYPE = "subject_token_type"
    const val ACCESS_TOKEN_TYPE = "urn:ietf:params:oauth:token-type:access_token"
    const val ISSUED_TOKEN_TYPE = "issued_token_type"

    /** Our parameter: the id of the grant to act under (it names the client). */
    const val DELEGATION_ID = "delegation_id"
}

/** A token-exchange request as read from the form: the accountant's token, the grant and the scopes asked for. */
class DelegationExchangeRequest(
    clientPrincipal: Authentication,
    val subjectToken: String,
    val delegationId: String,
    val scopes: Set<String>,
) : OAuth2AuthorizationGrantAuthenticationToken(AuthorizationGrantType.TOKEN_EXCHANGE, clientPrincipal, emptyMap())

/**
 * Reads `grant_type=urn:ietf:params:oauth:grant-type:token-exchange` with `subject_token` (an access token),
 * `subject_token_type` (`...:access_token`), `delegation_id` and an optional `scope`. Runs before Spring Authorization
 * Server's own token-exchange converter, so that one never sees these requests.
 */
class DelegationExchangeConverter : AuthenticationConverter {
    override fun convert(request: HttpServletRequest): Authentication? {
        if (request.getParameter("grant_type") != AuthorizationGrantType.TOKEN_EXCHANGE.value) return null
        val subjectToken = single(request, TokenExchangeParams.SUBJECT_TOKEN)
        if (single(request, TokenExchangeParams.SUBJECT_TOKEN_TYPE) != TokenExchangeParams.ACCESS_TOKEN_TYPE) {
            throw OAuth2AuthenticationException(OAuth2Error(OAuth2ErrorCodes.INVALID_REQUEST, "subject_token_type", null))
        }
        val delegationId = single(request, TokenExchangeParams.DELEGATION_ID)
        val scopes =
            request
                .getParameter("scope")
                ?.split(' ')
                ?.filter { it.isNotBlank() }
                ?.toSet()
                .orEmpty()
        val client = SecurityContextHolder.getContext().authentication
        return DelegationExchangeRequest(client, subjectToken, delegationId, scopes)
    }

    private fun single(
        request: HttpServletRequest,
        name: String,
    ): String {
        val values = request.getParameterValues(name)
        if (values == null || values.size != 1 || values[0].isBlank()) {
            throw OAuth2AuthenticationException(OAuth2Error(OAuth2ErrorCodes.INVALID_REQUEST, name, null))
        }
        return values[0]
    }
}

/** What the exchange provider needs: the deciding service, and the means to check the presented token and sign the new one. */
class TokenExchangeTools(
    val service: DelegatedTokenService,
    val decoder: JwtDecoder,
    val encoder: JwtEncoder,
    val authorizations: OAuth2AuthorizationService,
    val clock: Clock,
    /** The acting person's account tier for `act.tier` (AC02). */
    val tiers: AccountTierRepository,
)

/**
 * The delegation token exchange (N04). Checks the calling client (it must be registered for token exchange), the
 * presented access token (signature, life, still in the authorization store, issued to this same client, a person's
 * own token without `act`), then asks [DelegatedTokenService]. On success it signs a short access token: `sub` = the
 * client, `act.sub` = the accountant (and `act.tier`, their account tier, AC02), `scope` = the grant's scopes (or the asked subset), `delegation_id`, `tax_years`,
 * `countries`, `grant_exp`; no refresh token, no session. It carries no `ws` (AC03): a grant is to the person or the firm,
 * not to a workspace; the custodian exchange of AC05 adds `ws` = the managed taxpayer's workspace. A refusal is `invalid_grant` with the deny reason as
 * `error_description`; a lost decision record is `temporarily_unavailable` (`audit_unavailable`).
 */
class DelegationExchangeProvider(
    private val tools: TokenExchangeTools,
    private val props: IdentityProperties,
) : AuthenticationProvider {
    override fun supports(authentication: Class<*>): Boolean = DelegationExchangeRequest::class.java.isAssignableFrom(authentication)

    override fun authenticate(authentication: Authentication): Authentication {
        val request = authentication as DelegationExchangeRequest
        val client = request.principal as? OAuth2ClientAuthenticationToken
        val registered = client?.registeredClient
        if (client == null || !client.isAuthenticated || registered == null) throw error(OAuth2ErrorCodes.INVALID_CLIENT, null)
        if (AuthorizationGrantType.TOKEN_EXCHANGE !in registered.authorizationGrantTypes) {
            throw error(OAuth2ErrorCodes.UNAUTHORIZED_CLIENT, null)
        }
        val accountant = subjectOf(request.subjectToken, registered.clientId)
        return when (val outcome = tools.service.exchange(accountant, request.delegationId, request.scopes)) {
            is ExchangeOutcome.Issued ->
                OAuth2AccessTokenAuthenticationToken(
                    registered,
                    client,
                    sign(outcome, accountant, registered.clientId),
                    null,
                    mapOf(TokenExchangeParams.ISSUED_TOKEN_TYPE to TokenExchangeParams.ACCESS_TOKEN_TYPE),
                )
            is ExchangeOutcome.Refused -> throw error(OAuth2ErrorCodes.INVALID_GRANT, outcome.reason.code)
            ExchangeOutcome.AuditUnavailable -> throw error(OAuth2ErrorCodes.TEMPORARILY_UNAVAILABLE, "audit_unavailable")
        }
    }

    /** The person behind a still valid access token this client holds; anything else is `invalid_grant`. */
    private fun subjectOf(
        token: String,
        clientId: String,
    ): Subject.Person {
        val stored = tools.authorizations.findByToken(token, OAuth2TokenType.ACCESS_TOKEN)
        val active = stored?.accessToken?.isActive == true
        val jwt = if (active) runCatching { tools.decoder.decode(token) }.getOrNull() else null
        val person =
            jwt?.let { runCatching { Subjects.of(TokenClaims.principal(it.claims)) }.getOrNull() } as? Subject.Person
        if (person == null ||
            person.actor != null ||
            person.azp != clientId
        ) {
            throw error(OAuth2ErrorCodes.INVALID_GRANT, "subject_token_invalid")
        }
        return person
    }

    private fun sign(
        issued: ExchangeOutcome.Issued,
        accountant: Subject.Person,
        clientId: String,
    ): OAuth2AccessToken {
        val now = tools.clock.instant()
        val terms = issued.grant.terms
        // never past the grant's own end
        val expires = minOf(now.plus(Duration.ofMinutes(props.delegation.exchangeTokenMinutes)), terms.expiresAt)
        val claims =
            JwtClaimsSet
                .builder()
                .issuer(props.issuer)
                .subject(issued.grant.clientUserId.toString())
                .audience(listOf(props.audience))
                .issuedAt(now)
                .notBefore(now)
                .expiresAt(expires)
                .id(UUID.randomUUID().toString())
                .claim("azp", clientId)
                .claim("act", mapOf("sub" to accountant.sub, AccountTier.CLAIM to actorTier(accountant)))
                .claim("scope", issued.scopes.sorted())
                .claim("roles", emptyList<String>())
                .claim("amr", accountant.amr.sorted())
                .claim("delegation_id", issued.grant.id.toString())
                .claim("tax_years", terms.taxYears.sorted())
                .claim(TokenClaims.COUNTRIES, terms.countries.sorted())
                .claim(TokenClaims.GRANT_EXPIRES_AT, terms.expiresAt.epochSecond)
                .build()
        val jwt = tools.encoder.encode(JwtEncoderParameters.from(JwsHeader.with(SignatureAlgorithm.RS256).build(), claims))
        return OAuth2AccessToken(OAuth2AccessToken.TokenType.BEARER, jwt.tokenValue, now, expires, issued.scopes)
    }

    /**
     * The acting person's tier, in `act` (AC02). The exchanged token has no `tier` of its own: its `sub` is the client,
     * and a client's tier must never make an accountant feature available under their token, nor the accountant's tier a
     * client's account look like an accountant's.
     */
    private fun actorTier(accountant: Subject.Person): String =
        runCatching { UUID.fromString(accountant.sub) }.getOrNull()?.let { tools.tiers.tierOf(it).code } ?: AccountTier.PERSONAL.code

    private fun error(
        code: String,
        description: String?,
    ) = OAuth2AuthenticationException(OAuth2Error(code, description, null))
}
