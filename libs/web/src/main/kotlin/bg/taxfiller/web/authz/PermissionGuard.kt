package bg.taxfiller.web.authz

import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Decision
import bg.taxfiller.security.authz.DecisionContext
import bg.taxfiller.security.authz.DenyReason
import bg.taxfiller.security.authz.Permission
import bg.taxfiller.security.authz.PolicyDecider
import bg.taxfiller.security.authz.Resource
import bg.taxfiller.security.authz.Subject
import bg.taxfiller.security.authz.Subjects
import bg.taxfiller.web.ForbiddenException
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.web.ProblemException
import java.time.Clock

/** The grants revoked since their tokens were issued; services that do not track revocations pass none. */
fun interface RevokedGrants {
    fun ids(): Set<String>

    companion object {
        /** No service tracks `delegation.revoked` yet: a revoked grant ends with its 5-minute token. */
        val NONE: RevokedGrants = RevokedGrants { emptySet() }
    }
}

/**
 * The [PolicyDecider] with its context (time, revoked grants) and the HTTP answer to a refusal: `not_found` is a 404
 * with the record's own code, any other reason a 403 whose `code` is the reason. Used by the [Requires]
 * interceptor and by service code that decides on a record it loaded itself.
 */
class PermissionGuard(
    private val decider: PolicyDecider,
    private val clock: Clock,
    private val revoked: RevokedGrants = RevokedGrants.NONE,
) {
    /** Allowed only when every permission is: the first refusal wins. No permission at all is refused. */
    fun decide(
        subject: Subject,
        permissions: Collection<Permission>,
        resource: Resource,
    ): Decision {
        if (permissions.isEmpty()) return Decision.Deny(DenyReason.PERMISSION_MISSING)
        val context = DecisionContext(clock, revoked.ids())
        val decisions = permissions.map { decider.decide(subject, it, resource, context) }
        return decisions.firstOrNull { it is Decision.Deny } ?: decisions.first()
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

    companion object {
        /** 404 with [notFoundCode] for `not_found`, so a stranger cannot tell a refused record from a missing one; else 403. */
        fun problemFor(
            reason: DenyReason,
            notFoundCode: String,
        ): ProblemException = if (reason == DenyReason.NOT_FOUND) NotFoundException(notFoundCode) else ForbiddenException(reason.code)
    }
}
