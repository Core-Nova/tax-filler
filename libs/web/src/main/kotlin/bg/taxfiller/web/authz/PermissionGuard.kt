package bg.taxfiller.web.authz

import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.AuditOutcome
import bg.taxfiller.security.authz.Decision
import bg.taxfiller.security.authz.DecisionAudit
import bg.taxfiller.security.authz.DecisionContext
import bg.taxfiller.security.authz.DecisionInput
import bg.taxfiller.security.authz.DecisionRecorder
import bg.taxfiller.security.authz.DenyReason
import bg.taxfiller.security.authz.Permission
import bg.taxfiller.security.authz.PolicyDecider
import bg.taxfiller.security.authz.RequestTrace
import bg.taxfiller.security.authz.Resource
import bg.taxfiller.security.authz.RevokedGrants
import bg.taxfiller.security.authz.Subject
import bg.taxfiller.security.authz.Subjects
import bg.taxfiller.web.AuditUnavailableException
import bg.taxfiller.web.ForbiddenException
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.web.ProblemException
import org.slf4j.MDC
import java.time.Clock

/** The request a decision belongs to; the default reads the log context the request filter fills. */
fun interface RequestTraceSource {
    fun current(): RequestTrace

    companion object {
        /** `requestId` from [bg.taxfiller.web.RequestIdFilter]; `traceId` when a tracer puts one in the log context. */
        val MDC_TRACE: RequestTraceSource = RequestTraceSource { RequestTrace(MDC.get("requestId"), MDC.get("traceId")) }
    }
}

/**
 * The [PolicyDecider] with its context (time, revoked grants) and the HTTP answer to a refusal: `not_found` is a 404
 * with the record's own code, any other reason a 403 whose `code` is the reason. Used by the [Requires]
 * interceptor and by service code that decides on a record it loaded itself.
 *
 * Every decision goes through [audit] (PV08): each permission decided produces a decision record (`audit.decision.v1`).
 * When a record of a staff member or a delegate cannot be written the request is refused with 503 `audit_unavailable`.
 * A decision identical to one already recorded in the same request (the endpoint's `@Requires` and the service's own
 * check) is not recorded again ([decisions], O02): one access, one record.
 */
class PermissionGuard(
    private val decider: PolicyDecider,
    private val clock: Clock,
    private val revoked: RevokedGrants = RevokedGrants.NONE,
    private val audit: DecisionAudit = DecisionAudit(DecisionRecorder.UNAVAILABLE, "unknown"),
    private val trace: RequestTraceSource = RequestTraceSource.MDC_TRACE,
    private val firmFacts: FirmFacts = FirmFacts.NONE,
    private val decisions: RequestDecisions = ServletRequestDecisions(),
) {
    /** Allowed only when every permission is: the first refusal wins. No permission at all is refused. */
    fun decide(
        subject: Subject,
        permissions: Collection<Permission>,
        resource: Resource,
    ): Decision {
        if (permissions.isEmpty()) return Decision.Deny(DenyReason.PERMISSION_MISSING)
        val context = contextFor(subject, resource)
        val decisions = permissions.map { decider.decide(subject, it, resource, context) }
        recordAll(subject, permissions.zip(decisions), resource)
        return decisions.firstOrNull { it is Decision.Deny } ?: decisions.first()
    }

    /** Time and revoked grants for every decision; for a firm record also the service's [FirmFacts]. */
    private fun contextFor(
        subject: Subject,
        resource: Resource,
    ): DecisionContext {
        if (resource.firm == null) return DecisionContext(clock, revoked.ids())
        val firm = firmFacts.of(subject, resource)
        return DecisionContext(clock, revoked.ids(), firm.inactiveMembers, firm.restrictedClients, firm.portalAccess)
    }

    /**
     * Records the refusal of a record that does not exist (or whose id is not one of ours) and returns it: the decision
     * function never saw it, but the attempt is still a decision for the audit trail. [firm] is the firm the lookup was
     * made in (a firm service's active firm), so the record names it.
     */
    fun notFound(
        subject: Subject,
        permissions: Collection<Permission>,
        type: String,
        id: String,
        firm: String? = null,
    ): Decision.Deny {
        val deny = Decision.Deny(DenyReason.NOT_FOUND)
        recordAll(subject, permissions.map { it to deny }, Resource(type, id, owner = null, firm = firm))
        return deny
    }

    /** As [notFound] for a [Principal], throwing the 404 with [notFoundCode]. */
    fun requireFound(
        principal: Principal,
        permissions: Collection<Permission>,
        type: String,
        id: String,
        notFoundCode: String,
    ): Nothing {
        notFound(Subjects.of(principal), permissions, type, id)
        throw NotFoundException(notFoundCode)
    }

    fun allows(
        principal: Principal,
        permission: Permission,
        resource: Resource,
    ): Boolean = decide(Subjects.of(principal), listOf(permission), resource) is Decision.Allow

    /** Allows or throws the problem for the refusal; [notFoundCode] is the 404 code of the record's type. */
    fun require(
        principal: Principal,
        permission: Permission,
        resource: Resource,
        notFoundCode: String = DenyReason.NOT_FOUND.code,
    ): Decision.Allow = require(Subjects.of(principal), listOf(permission), resource, notFoundCode)

    fun require(
        subject: Subject,
        permissions: Collection<Permission>,
        resource: Resource,
        notFoundCode: String = DenyReason.NOT_FOUND.code,
    ): Decision.Allow =
        when (val decision = decide(subject, permissions, resource)) {
            is Decision.Allow -> decision
            is Decision.Deny -> throw problemFor(decision.reason, notFoundCode)
        }

    /** One record per permission decided; any record that refuses the request (staff, delegate) wins over the answer. */
    private fun recordAll(
        subject: Subject,
        decided: List<Pair<Permission, Decision>>,
        resource: Resource,
    ) {
        val current = trace.current()
        val outcomes = decided.map { (permission, decision) -> recordOnce(DecisionInput(subject, permission, resource, decision), current) }
        if (AuditOutcome.UNAVAILABLE in outcomes) throw AuditUnavailableException()
    }

    /** Records [input] unless this request already recorded (or sampled out) the same decision. */
    private fun recordOnce(
        input: DecisionInput,
        current: RequestTrace,
    ): AuditOutcome {
        if (decisions.seen(input)) return AuditOutcome.RECORDED
        val outcome = audit.audit(input, current)
        if (outcome == AuditOutcome.RECORDED || outcome == AuditOutcome.SAMPLED_OUT) decisions.remember(input)
        return outcome
    }

    companion object {
        /** 404 with [notFoundCode] for `not_found`, so a stranger cannot tell a refused record from a missing one; else 403. */
        fun problemFor(
            reason: DenyReason,
            notFoundCode: String,
        ): ProblemException = if (reason == DenyReason.NOT_FOUND) NotFoundException(notFoundCode) else ForbiddenException(reason.code)
    }
}
