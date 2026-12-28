package bg.taxfiller.conversation.event

import bg.taxfiller.conversation.service.AccessEventsService
import bg.taxfiller.conversation.service.FeedbackJobEvents
import bg.taxfiller.conversation.service.MemberStatusService
import bg.taxfiller.messaging.ClientAccessChanged
import bg.taxfiller.messaging.ConsumerRunner
import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.JobStatusChanged
import bg.taxfiller.messaging.MemberAbsenceRemoved
import bg.taxfiller.messaging.MemberAbsenceSet
import bg.taxfiller.messaging.MemberDeactivated
import bg.taxfiller.messaging.MemberJoined
import bg.taxfiller.messaging.PortalAccessChanged
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.context.SmartLifecycle

/**
 * identity's `identity.member.joined.v1`, `.deactivated.v1`, `.absence_set.v1` and `.absence_removed.v1` into the
 * member projections. A payload
 * that cannot be read throws, so the consumer retries and finally gives up with a log line naming the subject only.
 */
class MemberEventsListener(
    private val members: MemberStatusService,
    private val json: ObjectMapper,
) {
    fun onJoined(event: Event) {
        val joined = json.readValue(event.data, MemberJoined::class.java)
        members.joined(joined.firmId, joined.memberId, joined.userId, joined.occurredAt)
    }

    fun onAbsenceSet(event: Event) {
        members.absenceSet(json.readValue(event.data, MemberAbsenceSet::class.java))
    }

    fun onAbsenceRemoved(event: Event) {
        members.absenceRemoved(json.readValue(event.data, MemberAbsenceRemoved::class.java))
    }

    fun onDeactivated(event: Event) {
        val deactivated = json.readValue(event.data, MemberDeactivated::class.java)
        members.deactivated(deactivated.firmId, deactivated.userId, deactivated.occurredAt)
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

/** work-service's `work.job.status_changed.v1`: a filed job asks the client group's contacts for a rating (AF43). */
class WorkEventsListener(
    private val feedback: FeedbackJobEvents,
    private val json: ObjectMapper,
) {
    fun onJobStatusChanged(event: Event) {
        feedback.statusChanged(json.readValue(event.data, JobStatusChanged::class.java))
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
