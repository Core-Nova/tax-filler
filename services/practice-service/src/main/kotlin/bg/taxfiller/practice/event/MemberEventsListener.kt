package bg.taxfiller.practice.event

import bg.taxfiller.messaging.ConsumerRunner
import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.MemberDeactivated
import bg.taxfiller.messaging.MemberJoined
import bg.taxfiller.practice.service.MemberStatusService
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.context.SmartLifecycle
import java.time.Instant
import java.util.UUID

/**
 * identity's `identity.member.joined.v1`, `identity.member.changed.v1` and `identity.member.deactivated.v1` into the
 * member projection. A payload
 * that cannot be read throws, so the consumer retries and finally gives up with a log line naming the subject only.
 */
class MemberEventsListener(
    private val members: MemberStatusService,
    private val json: ObjectMapper,
) {
    fun onJoined(event: Event) {
        val joined = json.readValue(event.data, MemberJoined::class.java)
        members.joined(joined.firmId, joined.userId, joined.roles, joined.occurredAt)
    }

    /**
     * identity's `identity.member.changed.v1` (a partner changed the member's firm roles): `firmId`, `userId` and the
     * `roles` after the change; the rest is ignored. libs/messaging has no payload class for it yet, so it is read here.
     */
    fun onChanged(event: Event) {
        val payload = json.readTree(event.data)
        val firmId = UUID.fromString(payload.path(FIRM_ID).asText())
        val userId = UUID.fromString(payload.path(USER_ID).asText())
        val roles = payload.path(ROLES)
        require(roles.isArray) { "roles missing" }
        val at = Instant.parse(payload.path(OCCURRED_AT).asText())
        members.rolesChanged(firmId, userId, roles.map { it.asText() }, at)
    }

    fun onDeactivated(event: Event) {
        val deactivated = json.readValue(event.data, MemberDeactivated::class.java)
        members.deactivated(deactivated.firmId, deactivated.userId, deactivated.occurredAt)
    }

    companion object {
        /** identity's role change; under `identity.member.>`, so on stream `MEMBERS`. */
        const val MEMBER_CHANGED = "identity.member.changed.v1"
        private const val FIRM_ID = "firmId"
        private const val USER_ID = "userId"
        private const val ROLES = "roles"
        private const val OCCURRED_AT = "occurredAt"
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
