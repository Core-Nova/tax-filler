package bg.taxfiller.accounting.event

import bg.taxfiller.accounting.service.AccessEventsService
import bg.taxfiller.accounting.service.ClientStatusService
import bg.taxfiller.accounting.service.MemberStatusService
import bg.taxfiller.messaging.ClientAccessChanged
import bg.taxfiller.messaging.ClientStatusChanged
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
        members.joined(joined.firmId, joined.userId, joined.occurredAt)
    }

    fun onDeactivated(event: Event) {
        val deactivated = json.readValue(event.data, MemberDeactivated::class.java)
        members.deactivated(deactivated.firmId, deactivated.userId, deactivated.occurredAt)
    }
}

/**
 * practice-service's events: who may see a client group, the portal contacts' access, and the client's status, which
 * the erasure of a former client's bookkeeping depends on.
 */
class PracticeEventsListener(
    private val access: AccessEventsService,
    private val statuses: ClientStatusService,
    private val json: ObjectMapper,
) {
    fun onClientStatusChanged(event: Event) {
        statuses.changed(json.readValue(event.data, ClientStatusChanged::class.java))
    }

    fun onClientAccessChanged(event: Event) {
        access.clientAccessChanged(json.readValue(event.data, ClientAccessChanged::class.java))
    }

    fun onPortalAccessChanged(event: Event) {
        access.portalAccessChanged(json.readValue(event.data, PortalAccessChanged::class.java))
    }
}

/** Starts the durable consumers with the application and closes them on shutdown. */
class AccountingEventConsumers(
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
