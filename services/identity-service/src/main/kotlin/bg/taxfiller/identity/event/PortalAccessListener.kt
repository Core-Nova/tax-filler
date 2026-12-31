package bg.taxfiller.identity.event

import bg.taxfiller.identity.model.FeatureFlags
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
    private val flags: FeatureFlags,
) {
    fun onEvent(event: Event) {
        val change = json.readValue(event.data, PortalAccessChanged::class.java)
        val account = change.accountId?.let(UUID::fromString)
        val active = change.active && account != null
        val state = PortalContactState(change.firmId, change.portalAccessId, account, active, change.occurredAt, change.clientId)
        contacts.accessChanged(state, ended = change.status in ENDED, selfSignup = isSelfSignup(event, change))
    }

    /**
     * AF56: an access practice-service made for a sign-up from the firm's page (`origin: self_signup`), now active. With
     * `portal.self_signup` off, or without `origin` (an invitation), it is followed as before.
     */
    private fun isSelfSignup(
        event: Event,
        change: PortalAccessChanged,
    ): Boolean {
        if (change.status != ACTIVE || !flags.enabled(FeatureFlags.SELF_SIGNUP)) return false
        return json.readTree(event.data).path(ORIGIN).asText() == SELF_SIGNUP
    }

    private companion object {
        val ENDED = setOf("removed", "deleted")
        const val ACTIVE = "active"
        const val ORIGIN = "origin"
        const val SELF_SIGNUP = "self_signup"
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
