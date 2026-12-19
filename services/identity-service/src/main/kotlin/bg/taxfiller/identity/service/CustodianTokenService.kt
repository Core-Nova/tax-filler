package bg.taxfiller.identity.service

import bg.taxfiller.identity.model.CustodianOutcome
import bg.taxfiller.identity.model.CustodianScopes
import bg.taxfiller.identity.model.CustodianTerms
import bg.taxfiller.identity.model.FeatureFlags
import bg.taxfiller.identity.repository.AccountTierRepository
import bg.taxfiller.identity.repository.CustodyRepository
import bg.taxfiller.identity.repository.WorkspaceRepository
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
import java.time.Clock
import java.util.UUID

/**
 * Decides a custodian token exchange (AC05): may this person act for managed taxpayer [CustodianTerms.taxpayerId] in
 * their workspace, now? The person is asked as the custodian token would be: `sub` the taxpayer, `act.sub` the person,
 * `ws` the workspace (kept only when it is the person's own workspace: a `ws` they do not belong to is dropped, which
 * the decision answers with `not_found`), `tier` the person's current tier. The shared decision function then decides
 * `workspace.read` on the taxpayer's client record held by the custodian workspace ([CustodyRepository]): no custody is
 * `not_found`, custody in another workspace `workspace_mismatch`, the personal tier `tier_required`. Scopes asked
 * outside [CustodianScopes.ALL] are `permission_missing`. Every answer is a decision record (`audit.decision.v1`); a lost
 * one refuses. Behind flag `identity.custodian_exchange` (off): off, the request is unknown ([CustodianOutcome.Off]).
 */
@Service
class CustodianTokenService(
    private val custody: CustodyRepository,
    private val workspaces: WorkspaceRepository,
    private val tiers: AccountTierRepository,
    private val flags: FeatureFlags,
    private val decider: PolicyDecider,
    private val audit: DecisionAudit,
    private val clock: Clock,
) {
    private val log = LoggerFactory.getLogger(CustodianTokenService::class.java)

    /** [workspaceId] null means the person's own workspace; [requestedScopes] empty means every custodian scope. */
    fun exchange(
        person: Subject.Person,
        taxpayerId: String,
        workspaceId: String?,
        requestedScopes: Set<String>,
    ): CustodianOutcome {
        if (!flags.enabled(FeatureFlags.CUSTODIAN_EXCHANGE)) return CustodianOutcome.Off
        val personId = uuidOf(person.sub)
        val taxpayer = uuidOf(taxpayerId)
        if (personId == null || taxpayer == null || isDelegateOrSelf(person, taxpayer, personId)) {
            val unknown = DecisionInput(person, Permission.WORKSPACE_READ, Resource(CLIENT_TYPE, taxpayerId, owner = null), NOT_FOUND)
            return if (recorded(unknown)) CustodianOutcome.Refused(DenyReason.NOT_FOUND) else CustodianOutcome.AuditUnavailable
        }
        val own = workspaces.ownOf(personId)
        val asked = if (workspaceId == null) own else uuidOf(workspaceId)
        val custodian =
            person.copy(
                sub = taxpayer.toString(),
                actor = person.sub,
                roles = emptySet(),
                grant = null,
                ws = asked?.takeIf { it == own }?.toString(),
                wsRoles = emptySet(),
                tier = tiers.tierOf(personId).code,
            )
        val resource =
            Resource(CLIENT_TYPE, taxpayer.toString(), owner = taxpayer.toString(), workspace = custody.workspaceOf(taxpayer)?.toString())
        val decision = decide(custodian, resource, requestedScopes)
        if (!recorded(DecisionInput(custodian, Permission.WORKSPACE_READ, resource, decision))) return CustodianOutcome.AuditUnavailable
        if (decision is Decision.Deny) {
            log.info("custodian exchange refused reason={}", decision.reason.code)
            return CustodianOutcome.Refused(decision.reason)
        }
        log.info("custodian exchange taxpayer={} actor={}", taxpayer, person.sub)
        val scopes = requestedScopes.ifEmpty { CustodianScopes.ALL }
        return CustodianOutcome.Issued(CustodianTerms(taxpayer, UUID.fromString(custodian.ws), scopes))
    }

    private fun decide(
        custodian: Subject.Person,
        resource: Resource,
        requestedScopes: Set<String>,
    ): Decision {
        val decision = decider.decide(custodian, Permission.WORKSPACE_READ, resource, DecisionContext(clock))
        if (decision is Decision.Allow && !CustodianScopes.ALL.containsAll(requestedScopes)) {
            return Decision.Deny(DenyReason.PERMISSION_MISSING)
        }
        return decision
    }

    /** The caller already acts for someone, or names themself as the taxpayer. */
    private fun isDelegateOrSelf(
        person: Subject.Person,
        taxpayer: UUID,
        personId: UUID,
    ): Boolean = person.actor != null || taxpayer == personId

    /** False when the decision record could not be written. */
    private fun recorded(input: DecisionInput): Boolean =
        audit.audit(input, RequestTraceSource.MDC_TRACE.current()) != AuditOutcome.UNAVAILABLE

    private fun uuidOf(value: String): UUID? = runCatching { UUID.fromString(value) }.getOrNull()

    private companion object {
        /** The record a custodian exchange is decided on: the managed taxpayer as a client of the workspace. */
        const val CLIENT_TYPE = "client"
        val NOT_FOUND = Decision.Deny(DenyReason.NOT_FOUND)
    }
}
