package bg.taxfiller.identity.service

import bg.taxfiller.identity.model.WorkspaceSeat
import bg.taxfiller.identity.repository.ManagedClientRepository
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
import bg.taxfiller.web.AuditUnavailableException
import bg.taxfiller.web.ForbiddenException
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.web.authz.RequestTraceSource
import org.springframework.stereotype.Service
import java.time.Clock
import java.util.UUID

/**
 * Who may work with a workspace's managed clients (AC06), decided by the shared function on the workspace's record.
 * identity-service owns membership, so `ws` is not read from the token: the person is asked with `ws` = the workspace
 * only when they hold a seat in it (`workspace_member` of a solo workspace), which the decision's workspace relationship
 * then accepts for an accountant-tier person in person (`tierAccountant`; personal tier `tier_required`). No seat (another
 * workspace, a firm's, an unknown id) and every exchanged token are `not_found`: 404 `workspace_not_found`. A viewer
 * reads (`workspace.read`) but never changes: `permission_missing`. Every answer is a decision record; a lost one refuses.
 */
@Service
class ManagedClientAccess(
    private val clients: ManagedClientRepository,
    private val decider: PolicyDecider,
    private val audit: DecisionAudit,
    private val clock: Clock,
) {
    /** Allows [permission] on [workspaceId] (or one of its clients, [taxpayerId]) for [person], or throws the refusal. */
    fun require(
        person: Subject.Person,
        workspaceId: UUID,
        permission: Permission,
        taxpayerId: UUID? = null,
    ): WorkspaceSeat {
        val seat =
            person.sub
                .toUuid()
                ?.takeIf { person.actor == null }
                ?.let { clients.seatOf(workspaceId, it) }
        val asked = person.copy(ws = seat?.workspaceId?.toString(), wsRoles = emptySet())
        val resource = resourceOf(workspaceId, taxpayerId)
        val decision = decide(asked, permission, resource, seat)
        val recorded = audit.audit(DecisionInput(asked, permission, resource, decision), RequestTraceSource.MDC_TRACE.current())
        if (recorded == AuditOutcome.UNAVAILABLE) throw AuditUnavailableException()
        if (decision is Decision.Deny) throw refusal(decision.reason)
        return seat!!
    }

    private fun decide(
        person: Subject.Person,
        permission: Permission,
        resource: Resource,
        seat: WorkspaceSeat?,
    ): Decision {
        if (seat == null) return Decision.Deny(DenyReason.NOT_FOUND)
        val decision = decider.decide(person, permission, resource, DecisionContext(clock))
        val changes = permission != Permission.WORKSPACE_READ
        return if (decision is Decision.Allow && changes && !seat.canChange) Decision.Deny(DenyReason.PERMISSION_MISSING) else decision
    }

    /** The workspace's own record, or one of its clients: both held by the workspace itself (`Resource.workspace`). */
    private fun resourceOf(
        workspaceId: UUID,
        taxpayerId: UUID?,
    ): Resource =
        if (taxpayerId == null) {
            Resource(WORKSPACE_TYPE, workspaceId.toString(), owner = null, workspace = workspaceId.toString())
        } else {
            Resource(CLIENT_TYPE, taxpayerId.toString(), owner = null, workspace = workspaceId.toString())
        }

    private fun refusal(reason: DenyReason) =
        if (reason == DenyReason.NOT_FOUND) NotFoundException(WorkspaceService.WORKSPACE_NOT_FOUND) else ForbiddenException(reason.code)

    private fun String.toUuid(): UUID? = runCatching { UUID.fromString(this) }.getOrNull()

    private companion object {
        const val WORKSPACE_TYPE = "workspace"
        const val CLIENT_TYPE = "client"
    }
}
