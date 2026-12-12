package bg.taxfiller.identity.event

import bg.taxfiller.identity.model.PortalContactState
import bg.taxfiller.identity.service.PortalContactService
import bg.taxfiller.messaging.ConsumerRunner
import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.PortalAccessChanged
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.context.SmartLifecycle
import java.util.UUID

/**
 * practice-service's `practice.portal.access_changed.v1` into the portal contacts. A payload that cannot be read
 * throws, so the consumer retries and finally gives up with a log line naming the subject only.
 */
class PortalAccessListener(
    private val contacts: PortalContactService,
    private val json: ObjectMapper,
) {
    fun onEvent(event: Event) {
        val change = json.readValue(event.data, PortalAccessChanged::class.java)
        val account = change.accountId?.let(UUID::fromString)
        val active = change.active && account != null
        val state = PortalContactState(change.firmId, change.portalAccessId, account, active, change.occurredAt)
        contacts.accessChanged(state, ended = change.status in ENDED)
    }

    private companion object {
        val ENDED = setOf("removed", "deleted")
    }
}

/** Runs the durable consumer of `practice.portal.access_changed.v1` on the PRACTICE stream while the application is up. */
class PortalAccessConsumer(
    private val runner: ConsumerRunner,
) : SmartLifecycle {
    override fun start() {
        runner.start()
    }

    override fun stop() = runner.close()

    override fun isRunning(): Boolean = runner.running
}
