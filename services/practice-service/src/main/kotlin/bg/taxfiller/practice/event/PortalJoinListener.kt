package bg.taxfiller.practice.event

import bg.taxfiller.messaging.ContactJoined
import bg.taxfiller.messaging.Event
import bg.taxfiller.practice.service.PortalJoinService
import com.fasterxml.jackson.databind.ObjectMapper

/**
 * identity's `identity.firm.contact_joined.v1`: the contact accepted the portal invitation. A payload that cannot be
 * read throws, so the consumer retries and finally gives up with a log line naming the subject only.
 */
class PortalJoinListener(
    private val joins: PortalJoinService,
    private val json: ObjectMapper,
) {
    fun onJoined(event: Event) {
        val joined = json.readValue(event.data, ContactJoined::class.java)
        joins.joined(joined.firmId, joined.portalAccessId, joined.invitationId, joined.userId)
    }
}
