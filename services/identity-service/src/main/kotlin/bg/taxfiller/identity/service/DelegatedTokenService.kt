package bg.taxfiller.identity.service

import bg.taxfiller.identity.model.DelegationGrant
import bg.taxfiller.identity.model.GrantStatus
import bg.taxfiller.identity.repository.DelegationGrantRepository
import bg.taxfiller.security.authz.AuditOutcome
import bg.taxfiller.security.authz.Decision
import bg.taxfiller.security.authz.DecisionAudit
import bg.taxfiller.security.authz.DecisionContext
import bg.taxfiller.security.authz.DecisionInput
import bg.taxfiller.security.authz.DenyReason
import bg.taxfiller.security.authz.Permission
import bg.taxfiller.security.authz.PolicyDecider
import bg.taxfiller.security.authz.Resource
import bg.taxfiller.security.authz.Subject
import bg.taxfiller.web.authz.RequestTraceSource
import org.slf4j.LoggerFactory
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.util.UUID

/** The answer to an exchange request: the grant and scopes to put in the token, or why not. */
sealed interface ExchangeOutcome {
    data class Issued(
        val grant: DelegationGrant,
        val scopes: Set<String>,
    ) : ExchangeOutcome

    data class Refused(
        val reason: DenyReason,
    ) : ExchangeOutcome

    /** The decision record could not be written: an exchange is a delegate's access and fails closed. */
    data object AuditUnavailable : ExchangeOutcome
}

/**
 * Decides a token exchange (N04): may this accountant act for the client of grant [grantId] now, with these scopes?
 * The accountant is asked as the delegate of that grant would be (`grant.use`, held by the delegate of its own grant):
 * the shared decision function checks the end and the revocation (`grant_expired`); this service checks that the grant
 * is the caller's (else `not_found`), that their accountant profile is still verified
 * (else `accountant_not_verified`, N01) and they still hold the ACCOUNTANT role and that the asked scopes are in the
 * grant (else `permission_missing`). A grant to a firm (AX04) is the caller's when they are a member of that firm: an
 * active partner, accountant or assistant may use it, a deactivated member is refused as under a revoked grant
 * (`grant_expired`), other roles get `permission_missing` ([FirmGrantPolicy]). Every answer is recorded as a decision
 * (`audit.decision.v1`).
 */
@Service
class DelegatedTokenService(
    private val grants: DelegationGrantRepository,
    private val holders: FirmGrantPolicy,
    private val decider: PolicyDecider,
    private val audit: DecisionAudit,
    private val clock: Clock,
) {
    private val log = LoggerFactory.getLogger(DelegatedTokenService::class.java)

    /** [requestedScopes] empty means every scope of the grant. */
    @Transactional
    fun exchange(
        accountant: Subject.Person,
        grantId: String,
        requestedScopes: Set<String>,
    ): ExchangeOutcome {
        val grant = runCatching { UUID.fromString(grantId) }.getOrNull()?.let { grants.findById(it) }
        val holder = runCatching { UUID.fromString(accountant.sub) }.getOrNull()
        if (grant == null || holder == null || !isGrantHolder(accountant, grant, holder)) {
            return refuse(DecisionInput(accountant, Permission.GRANT_USE, Resource(GRANT_TYPE, grantId, owner = null), NOT_FOUND))
        }
        val delegate =
            accountant.copy(sub = grant.clientUserId.toString(), actor = accountant.sub, grant = DelegationGrantService.asGrant(grant))
        val resource = DelegationGrantService.resourceOf(grant)
        val decision = decide(delegate, resource, grant, requestedScopes)
        val outcome = audit.audit(DecisionInput(delegate, Permission.GRANT_USE, resource, decision), RequestTraceSource.MDC_TRACE.current())
        if (outcome == AuditOutcome.UNAVAILABLE) return ExchangeOutcome.AuditUnavailable
        if (decision is Decision.Deny) {
            log.info("token exchange refused grant={} reason={}", grant.id, decision.reason.code)
            return ExchangeOutcome.Refused(decision.reason)
        }
        log.info("token exchange grant={} actor={}", grant.id, accountant.sub)
        return ExchangeOutcome.Issued(grant, requestedScopes.ifEmpty { grant.terms.scopes })
    }

    private fun isGrantHolder(
        accountant: Subject.Person,
        grant: DelegationGrant,
        holder: UUID,
    ): Boolean = accountant.actor == null && holders.isHolder(grant, holder)

    private fun decide(
        delegate: Subject.Person,
        resource: Resource,
        grant: DelegationGrant,
        requestedScopes: Set<String>,
    ): Decision {
        holders.useDenial(grant, UUID.fromString(delegate.actor))?.let { return Decision.Deny(it) }
        val revoked = if (grant.status == GrantStatus.ACTIVE) emptySet() else setOf(grant.id.toString())
        val decision = decider.decide(delegate, Permission.GRANT_USE, resource, DecisionContext(clock, revoked))
        if (decision is Decision.Allow &&
            !grant.terms.scopes.containsAll(requestedScopes)
        ) {
            return Decision.Deny(DenyReason.PERMISSION_MISSING)
        }
        return decision
    }

    private fun refuse(input: DecisionInput): ExchangeOutcome {
        val outcome = audit.audit(input, RequestTraceSource.MDC_TRACE.current())
        if (outcome == AuditOutcome.UNAVAILABLE) return ExchangeOutcome.AuditUnavailable
        return ExchangeOutcome.Refused((input.decision as Decision.Deny).reason)
    }

    private companion object {
        const val GRANT_TYPE = DelegationGrantService.GRANT_TYPE
        val NOT_FOUND = Decision.Deny(DenyReason.NOT_FOUND)
    }
}
