package bg.taxfiller.identity.config

import bg.taxfiller.identity.IdentityProperties
import bg.taxfiller.identity.model.AccountTier
import bg.taxfiller.identity.model.CustodianOutcome
import bg.taxfiller.identity.model.CustodianTerms
import bg.taxfiller.identity.repository.AccountTierRepository
import bg.taxfiller.identity.service.CustodianTokenService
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

    /** Our parameter (AC05): the managed taxpayer a custodian acts for, instead of [DELEGATION_ID]. */
    const val TAXPAYER_ID = "taxpayer_id"

    /** Our optional parameter (AC05): the workspace holding the managed taxpayer; absent, the person's own workspace. */
    const val WORKSPACE_ID = "workspace_id"
}

/** Whom an exchanged token acts for: a client under a grant (PV10), or a managed taxpayer in custody (AC05). */
sealed interface ExchangeTarget {
    data class Grant(
        val delegationId: String,
    ) : ExchangeTarget

    data class Custody(
        val taxpayerId: String,
        val workspaceId: String?,
    ) : ExchangeTarget
}

/** A token-exchange request as read from the form: the person's token, whom to act for and the scopes asked for. */
class DelegationExchangeRequest(
    clientPrincipal: Authentication,
    val subjectToken: String,
    val target: ExchangeTarget,
    val scopes: Set<String>,
) : OAuth2AuthorizationGrantAuthenticationToken(AuthorizationGrantType.TOKEN_EXCHANGE, clientPrincipal, emptyMap())

/**
 * Reads `grant_type=urn:ietf:params:oauth:grant-type:token-exchange` with `subject_token` (an access token),
 * `subject_token_type` (`...:access_token`), either `delegation_id` or `taxpayer_id` (with an optional `workspace_id`,
 * AC05), and an optional `scope`. Runs before Spring Authorization Server's own token-exchange converter, so that one
 * never sees these requests.
 */
class DelegationExchangeConverter : AuthenticationConverter {
    override fun convert(request: HttpServletRequest): Authentication? {
        if (request.getParameter("grant_type") != AuthorizationGrantType.TOKEN_EXCHANGE.value) return null
        val subjectToken = single(request, TokenExchangeParams.SUBJECT_TOKEN)
        if (single(request, TokenExchangeParams.SUBJECT_TOKEN_TYPE) != TokenExchangeParams.ACCESS_TOKEN_TYPE) {
            throw OAuth2AuthenticationException(OAuth2Error(OAuth2ErrorCodes.INVALID_REQUEST, "subject_token_type", null))
        }
        val target = targetOf(request)
        val scopes =
            request
                .getParameter("scope")
                ?.split(' ')
                ?.filter { it.isNotBlank() }
                ?.toSet()
                .orEmpty()
        val client = SecurityContextHolder.getContext().authentication
        return DelegationExchangeRequest(client, subjectToken, target, scopes)
    }

    /** `delegation_id`, or else `taxpayer_id` (and an optional `workspace_id`); both at once is `invalid_request`. */
    private fun targetOf(request: HttpServletRequest): ExchangeTarget {
        if (request.getParameterValues(TokenExchangeParams.TAXPAYER_ID) == null) {
            return ExchangeTarget.Grant(single(request, TokenExchangeParams.DELEGATION_ID))
        }
        if (request.getParameterValues(TokenExchangeParams.DELEGATION_ID) != null) {
            throw OAuth2AuthenticationException(OAuth2Error(OAuth2ErrorCodes.INVALID_REQUEST, TokenExchangeParams.DELEGATION_ID, null))
        }
        val workspace =
            request.getParameterValues(TokenExchangeParams.WORKSPACE_ID)?.let {
                single(request, TokenExchangeParams.WORKSPACE_ID)
            }
        return ExchangeTarget.Custody(single(request, TokenExchangeParams.TAXPAYER_ID), workspace)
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

/** The services deciding an exchange: [grants] for `delegation_id` (PV10), [custodians] for `taxpayer_id` (AC05). */
class ExchangeDeciders(
    val grants: DelegatedTokenService,
    val custodians: CustodianTokenService,
)

/** What the exchange provider needs: the deciding services, and the means to check the presented token and sign the new one. */
class TokenExchangeTools(
    val deciders: ExchangeDeciders,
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
 * not to a workspace. The custodian exchange (AC05, `taxpayer_id`, flag `identity.custodian_exchange`) asks
 * [CustodianTokenService] instead and signs `sub` = the managed taxpayer, `act.sub`/`act.tier` = the person, `ws` = the
 * workspace holding the taxpayer, `scope`, and no grant claims (`delegation_id`, `tax_years`, `countries`, `grant_exp`);
 * with the flag off `taxpayer_id` is `invalid_request`. A refusal is `invalid_grant` with the deny reason as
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
        val token =
            when (val target = request.target) {
                is ExchangeTarget.Grant -> grantToken(accountant, target, request.scopes, registered.clientId)
                is ExchangeTarget.Custody -> custodianToken(accountant, target, request.scopes, registered.clientId)
            }
        return OAuth2AccessTokenAuthenticationToken(
            registered,
            client,
            token,
            null,
            mapOf(TokenExchangeParams.ISSUED_TOKEN_TYPE to TokenExchangeParams.ACCESS_TOKEN_TYPE),
        )
    }

    private fun grantToken(
        accountant: Subject.Person,
        target: ExchangeTarget.Grant,
        scopes: Set<String>,
        clientId: String,
    ): OAuth2AccessToken =
        when (val outcome = tools.deciders.grants.exchange(accountant, target.delegationId, scopes)) {
            is ExchangeOutcome.Issued -> sign(outcome, accountant, clientId)
            is ExchangeOutcome.Refused -> throw error(OAuth2ErrorCodes.INVALID_GRANT, outcome.reason.code)
            ExchangeOutcome.AuditUnavailable -> throw error(OAuth2ErrorCodes.TEMPORARILY_UNAVAILABLE, AUDIT_UNAVAILABLE)
        }

    private fun custodianToken(
        person: Subject.Person,
        target: ExchangeTarget.Custody,
        scopes: Set<String>,
        clientId: String,
    ): OAuth2AccessToken =
        when (val outcome = tools.deciders.custodians.exchange(person, target.taxpayerId, target.workspaceId, scopes)) {
            is CustodianOutcome.Issued -> signCustodian(outcome.terms, person, clientId)
            is CustodianOutcome.Refused -> throw error(OAuth2ErrorCodes.INVALID_GRANT, outcome.reason.code)
            CustodianOutcome.AuditUnavailable -> throw error(OAuth2ErrorCodes.TEMPORARILY_UNAVAILABLE, AUDIT_UNAVAILABLE)
            CustodianOutcome.Off -> throw error(OAuth2ErrorCodes.INVALID_REQUEST, TokenExchangeParams.TAXPAYER_ID)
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
     * A custodian token (AC05): `sub` the managed taxpayer, `act` the person and their tier, `ws` the workspace that holds
     * the taxpayer, the custodian scopes; no grant claims and no `roles`. As short as a delegated token.
     */
    private fun signCustodian(
        terms: CustodianTerms,
        person: Subject.Person,
        clientId: String,
    ): OAuth2AccessToken {
        val now = tools.clock.instant()
        val expires = now.plus(Duration.ofMinutes(props.delegation.exchangeTokenMinutes))
        val claims =
            JwtClaimsSet
                .builder()
                .issuer(props.issuer)
                .subject(terms.taxpayerId.toString())
                .audience(listOf(props.audience))
                .issuedAt(now)
                .notBefore(now)
                .expiresAt(expires)
                .id(UUID.randomUUID().toString())
                .claim("azp", clientId)
                .claim("act", mapOf("sub" to person.sub, AccountTier.CLAIM to actorTier(person)))
                .claim("scope", terms.scopes.sorted())
                .claim("roles", emptyList<String>())
                .claim("amr", person.amr.sorted())
                .claim(TokenClaims.WS, terms.workspaceId.toString())
                .build()
        val jwt = tools.encoder.encode(JwtEncoderParameters.from(JwsHeader.with(SignatureAlgorithm.RS256).build(), claims))
        return OAuth2AccessToken(OAuth2AccessToken.TokenType.BEARER, jwt.tokenValue, now, expires, terms.scopes)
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

    private companion object {
        const val AUDIT_UNAVAILABLE = "audit_unavailable"
    }
}
