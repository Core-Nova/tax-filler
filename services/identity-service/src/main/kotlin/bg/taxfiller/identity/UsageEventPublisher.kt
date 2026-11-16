package bg.taxfiller.identity

import bg.taxfiller.messaging.CommandPublisher
import bg.taxfiller.messaging.IdentityEvents
import bg.taxfiller.messaging.JetStreamCommandPublisher
import bg.taxfiller.messaging.UserEvent
import com.fasterxml.jackson.databind.ObjectMapper
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Qualifier
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.transaction.support.TransactionSynchronization
import org.springframework.transaction.support.TransactionSynchronizationManager
import java.time.Clock
import java.util.UUID

/** Account events for the usage counters (`contracts/events/usage.md`). Ids only, never an address. */
interface UsageEventPublisher {
    fun userRegistered(userId: UUID)

    fun userVerified(userId: UUID)
}

/**
 * Publishes `user.registered` and `user.verified` on the IDENTITY stream after the surrounding
 * transaction commits. A lost event costs one count; a failure is logged without personal data.
 */
class NatsUsageEventPublisher(
    private val publisher: CommandPublisher,
    private val json: ObjectMapper,
    private val clock: Clock,
) : UsageEventPublisher {
    private val log = LoggerFactory.getLogger(NatsUsageEventPublisher::class.java)

    override fun userRegistered(userId: UUID) = afterCommit { publish(IdentityEvents.REGISTERED, userId) }

    override fun userVerified(userId: UUID) = afterCommit { publish(IdentityEvents.VERIFIED, userId) }

    private fun afterCommit(action: () -> Unit) {
        if (!TransactionSynchronizationManager.isSynchronizationActive()) {
            action()
            return
        }
        TransactionSynchronizationManager.registerSynchronization(
            object : TransactionSynchronization {
                override fun afterCommit() = action()
            },
        )
    }

    private fun publish(
        subject: String,
        userId: UUID,
    ) {
        try {
            val event = UserEvent(UUID.randomUUID(), clock.instant(), userId)
            publisher.publish(subject, event.eventId.toString(), json.writeValueAsBytes(event))
        } catch (e: Exception) {
            log.warn("usage event not published subject={} error={}", subject, e.javaClass.simpleName)
        }
    }
}

/** Wiring: a lazily connecting publisher on the IDENTITY stream (created if missing, left alone if it exists). */
@Configuration
class UsageEventsConfig {
    @Bean(destroyMethod = "close")
    fun identityStreamPublisher(props: IdentityProperties): JetStreamCommandPublisher =
        JetStreamCommandPublisher(props.natsUrl, "identity-service-usage", IdentityEvents.streamSpec)

    @Bean
    fun usageEventPublisher(
        @Qualifier("identityStreamPublisher") publisher: JetStreamCommandPublisher,
        json: ObjectMapper,
        clock: Clock,
    ): UsageEventPublisher = NatsUsageEventPublisher(publisher, json, clock)
}
