package bg.taxfiller.filing.service

import bg.taxfiller.filing.model.CaseResources
import bg.taxfiller.filing.model.FeatureFlags
import bg.taxfiller.filing.model.RegisteredJurisdiction
import bg.taxfiller.filing.model.SlotFactsSource
import bg.taxfiller.filing.model.SlotsUnavailableException
import bg.taxfiller.filing.model.TaxCase
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.AuditOutcome
import bg.taxfiller.security.authz.Decision
import bg.taxfiller.security.authz.DecisionAudit
import bg.taxfiller.security.authz.DecisionContext
import bg.taxfiller.security.authz.DecisionInput
import bg.taxfiller.security.authz.Permission
import bg.taxfiller.security.authz.PolicyDecider
import bg.taxfiller.security.authz.Resource
import bg.taxfiller.security.authz.ResourceTypes
import bg.taxfiller.security.authz.Subjects
import bg.taxfiller.web.AuditUnavailableException
import bg.taxfiller.web.ProblemException
import bg.taxfiller.web.authz.PermissionGuard
import bg.taxfiller.web.authz.RequestTraceSource
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Service
import java.time.Clock
import java.util.UUID

/**
 * Who may open a case (`POST /cases`). The taxpayer in person: `case.manage` on their own account, as before. With flag
 * `accountant.taxpayer_access` on for the taxpayer (AC06), also the custodian of a managed taxpayer (AC05 token: an actor,
 * no grant, `ws` the workspace identity verified at the exchange): a new case is `case.create` on the taxpayer's record
 * held by that workspace, decided with the workspace's slots for the season ([SlotFactsSource], condition
 * `slotAvailable`) and the jurisdiction's status; an existing case is `case.read` on it. A delegate under a grant (and a
 * custodian with the flag off) stays refused with `owner_in_person_required`. Every decision is recorded; a lost record
 * refuses (503 `audit_unavailable`).
 */
@Service
@Suppress("LongParameterList") // constructor injection of the collaborators of one decision
class CaseOpeningAccess(
    private val guard: PermissionGuard,
    private val decider: PolicyDecider,
    private val audit: DecisionAudit,
    private val slots: SlotFactsSource,
    private val flags: FeatureFlags,
    private val clock: Clock,
) {
    /** The workspace a custodian opens for, or null for the taxpayer in person; anyone else is refused here. */
    fun custodianWorkspace(principal: Principal): UUID? {
        val workspace = principal.ws?.let { runCatching { UUID.fromString(it) }.getOrNull() }
        val custodian = principal.actor != null && principal.delegationId == null && workspace != null
        if (custodian && flags.enabled(FeatureFlags.TAXPAYER_ACCESS, principal.subject)) return workspace
        val own = Resource(ResourceTypes.ACCOUNT, principal.subject, owner = principal.subject)
        guard.require(principal, Permission.CASE_MANAGE, own)
        return null
    }

    /** A custodian may read the case that already exists (it must be held by their workspace). */
    fun requireExisting(
        principal: Principal,
        case: TaxCase,
    ) {
        guard.require(principal, Permission.CASE_READ, CaseResources.of(case, CaseResources.CASE, flags), CaseResources.CASE_NOT_FOUND)
    }

    /** A custodian's new case in [target]: `case.create` with the workspace's slots for the season. */
    fun requireNew(
        principal: Principal,
        workspace: UUID,
        target: RegisteredJurisdiction,
        bearerToken: String,
    ) {
        val taxpayer = UUID.fromString(principal.subject)
        val facts =
            try {
                slots.facts(workspace, target.taxYear, taxpayer, bearerToken)
            } catch (_: SlotsUnavailableException) {
                throw ProblemException(
                    HttpStatus.SERVICE_UNAVAILABLE,
                    "slots_unavailable",
                    "The client slots are not available right now",
                )
            }
        val subject = Subjects.of(principal)
        val resource =
            Resource(
                type = CaseResources.CASE,
                id = "new",
                owner = principal.subject,
                taxYear = target.taxYear,
                country = target.country,
                workspace = workspace.toString(),
                jurisdictionOpen = target.isOpen,
            )
        val decision = decider.decide(subject, Permission.CASE_CREATE, resource, DecisionContext(clock, slots = facts))
        val input = DecisionInput(subject, Permission.CASE_CREATE, resource, decision)
        val recorded = audit.audit(input, RequestTraceSource.MDC_TRACE.current())
        if (recorded == AuditOutcome.UNAVAILABLE) throw AuditUnavailableException()
        if (decision is Decision.Deny) throw PermissionGuard.problemFor(decision.reason, CaseResources.CASE_NOT_FOUND)
    }
}
