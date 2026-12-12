package bg.taxfiller.identity.service

import bg.taxfiller.identity.model.ContactPoints
import bg.taxfiller.identity.repository.ContactPointRepository
import bg.taxfiller.security.Principal
import bg.taxfiller.security.Scopes
import bg.taxfiller.web.ForbiddenException
import org.slf4j.LoggerFactory
import org.springframework.stereotype.Service
import java.util.UUID

/**
 * Tells another service where one account can be reached. Only a machine token (client credentials) with the scope
 * `contact-points:read` is answered; a person's token never is, whatever their role or scopes.
 */
@Service
class ContactPointService(
    private val contacts: ContactPointRepository,
) {
    private val log = LoggerFactory.getLogger(ContactPointService::class.java)

    /** An unknown, unverified, locked or deleted account gives the same answer: no address. */
    fun of(
        caller: Principal?,
        accountId: UUID,
    ): ContactPoints {
        if (caller == null || !isService(caller) || Scopes.CONTACT_POINTS_READ !in caller.scopes) {
            log.warn("contact points refused client={}", caller?.azp)
            throw ForbiddenException(REFUSED)
        }
        return ContactPoints(contacts.verifiedEmail(accountId))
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
