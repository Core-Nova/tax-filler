package bg.taxfiller.practice.event

import bg.taxfiller.messaging.ConsumerRunner
import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.MemberDeactivated
import bg.taxfiller.messaging.MemberJoined
import bg.taxfiller.practice.service.MemberStatusService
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
        members.joined(joined.firmId, joined.userId, joined.roles)
    }

    fun onDeactivated(event: Event) {
        val deactivated = json.readValue(event.data, MemberDeactivated::class.java)
        members.deactivated(deactivated.firmId, deactivated.userId)
    }
}

/** Starts the member consumers with the application and closes them on shutdown. */
class MemberEventConsumers(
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
