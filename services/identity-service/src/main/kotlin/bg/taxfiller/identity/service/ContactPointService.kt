package bg.taxfiller.identity.service

import bg.taxfiller.identity.model.ContactPoints
import bg.taxfiller.identity.repository.ContactPointRepository
import bg.taxfiller.security.Principal
import bg.taxfiller.security.Scopes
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
import bg.taxfiller.web.ForbiddenException
import bg.taxfiller.web.authz.RequestTraceSource
import org.slf4j.LoggerFactory
import org.springframework.stereotype.Service
import java.time.Clock
import java.util.UUID

/**
 * Tells another service where one account can be reached. Only a machine token (client credentials) with the scope
 * `contact-points:read` is answered; a person's token never is, whatever their role or scopes.
 *
 * O02: every answer is a service reading one person's data, so it is a decision record (`account.contact.read` by
 * the service set `notification-service`, owner = the account) that the person sees under "who saw my data". The
 * record is mandatory: when it cannot be written the call is refused with 503 `audit_unavailable` (as AC07's approval
 * links), and the notice waits for the consumer's next delivery.
 */
@Service
class ContactPointService(
    private val contacts: ContactPointRepository,
    private val decider: PolicyDecider,
    private val audit: DecisionAudit,
    private val clock: Clock,
    private val phones: VerifiedPhones,
) {
    private val log = LoggerFactory.getLogger(ContactPointService::class.java)

    /**
     * An unknown, unverified, locked or deleted account gives the same answer: no address and no number. The number is
     * only a verified one (AF21), and none while `identity.phone_number` is off.
     */
    fun of(
        caller: Principal?,
        accountId: UUID,
    ): ContactPoints {
        if (caller == null || !isService(caller) || Scopes.CONTACT_POINTS_READ !in caller.scopes) {
            log.warn("contact points refused client={}", caller?.azp)
            throw ForbiddenException(REFUSED)
        }
        record(caller, accountId)
        return ContactPoints(contacts.verifiedEmail(accountId), phones.of(accountId))
    }

    /** Decides and records the read; a service the catalogue gives no `account.contact.read` is refused as before. */
    private fun record(
        caller: Principal,
        accountId: UUID,
    ) {
        val subject = Subjects.of(caller)
        val resource = Resource(ResourceTypes.ACCOUNT, accountId.toString(), owner = accountId.toString())
        val decision = decider.decide(subject, Permission.ACCOUNT_CONTACT_READ, resource, DecisionContext(clock))
        val input = DecisionInput(subject, Permission.ACCOUNT_CONTACT_READ, resource, decision)
        val outcome = audit.audit(input, RequestTraceSource.MDC_TRACE.current())
        if (outcome == AuditOutcome.LOST || outcome == AuditOutcome.UNAVAILABLE) throw AuditUnavailableException()
        if (decision is Decision.Deny) {
            log.warn("contact points refused client={} reason={}", caller.azp, decision.reason.code)
            throw ForbiddenException(REFUSED)
        }
    }

    /** Client-credentials tokens name the client as subject and carry nothing of a person. */
    private fun isService(caller: Principal): Boolean =
        caller.subject == caller.azp &&
            caller.actor == null &&
            caller.roles.isEmpty() &&
            caller.delegationId == null &&
            caller.sessionId == null &&
            caller.ws == null

    private companion object {
        const val REFUSED = "service_scope_required"
    }
}
