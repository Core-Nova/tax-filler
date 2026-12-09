package bg.taxfiller.conversation.event

import bg.taxfiller.conversation.service.AccessEventsService
import bg.taxfiller.conversation.service.MemberStatusService
import bg.taxfiller.messaging.ClientAccessChanged
import bg.taxfiller.messaging.ConsumerRunner
import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.MemberDeactivated
import bg.taxfiller.messaging.MemberJoined
import bg.taxfiller.messaging.PortalAccessChanged
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.context.SmartLifecycle

/**
 * identity's `identity.member.joined.v1` and `identity.member.deactivated.v1` into the member projection. A payload
 * that cannot be read throws, so the consumer retries and finally gives up with a log line naming the subject only.
 */
class MemberEventsListener(
    private val members: MemberStatusService,
    private val json: ObjectMapper,
) {
    fun onJoined(event: Event) {
        val joined = json.readValue(event.data, MemberJoined::class.java)
        members.joined(joined.firmId, joined.userId)
    }

    fun onDeactivated(event: Event) {
        val deactivated = json.readValue(event.data, MemberDeactivated::class.java)
        members.deactivated(deactivated.firmId, deactivated.userId)
    }
}

/**
 * practice-service's events: `practice.client.access_changed.v1` and `practice.portal.access_changed.v1` into the
 * access projection (restricted clients; the portal contacts who may write in client chat, slice B).
 */
class PracticeEventsListener(
    private val access: AccessEventsService,
    private val json: ObjectMapper,
) {
    fun onClientAccessChanged(event: Event) {
        access.clientAccessChanged(json.readValue(event.data, ClientAccessChanged::class.java))
    }

    fun onPortalAccessChanged(event: Event) {
        access.portalAccessChanged(json.readValue(event.data, PortalAccessChanged::class.java))
    }
}

/** Starts the durable consumers with the application and closes them on shutdown. */
class ConversationEventConsumers(
    private val runners: List<ConsumerRunner>,
) : SmartLifecycle {
    override fun start() {
        runners.forEach { it.start() }
    }

    override fun stop() {
        runners.forEach { it.close() }
    }

    override fun isRunning(): Boolean = runners.any { it.running }
}
