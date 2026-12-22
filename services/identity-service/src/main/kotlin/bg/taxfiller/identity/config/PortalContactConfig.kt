package bg.taxfiller.identity.config

import bg.taxfiller.identity.event.PortalAccessConsumer
import bg.taxfiller.identity.event.PortalAccessListener
import bg.taxfiller.identity.model.FeatureFlags
import bg.taxfiller.identity.service.PortalContactService
import bg.taxfiller.messaging.ConsumerRunner
import bg.taxfiller.messaging.ConsumerSettings
import bg.taxfiller.messaging.PracticeEvents
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

/** Wiring of portal contacts: the listener of practice-service's portal accesses (tests call it directly). */
@Configuration
class PortalContactConfig {
    @Bean
    fun portalAccessListener(
        contacts: PortalContactService,
        json: ObjectMapper,
        flags: FeatureFlags,
    ): PortalAccessListener = PortalAccessListener(contacts, json, flags)
}

/** The durable consumer (asyncapi: `identity-practice-portal-access-changed`). */
@Configuration
@ConditionalOnProperty(prefix = "taxfiller.identity.firms", name = ["consumer-enabled"], havingValue = "true", matchIfMissing = true)
class PortalContactConsumerConfig {
    @Bean
    fun portalAccessConsumer(
        identity: IdentityProperties,
        listener: PortalAccessListener,
    ): PortalAccessConsumer =
        PortalAccessConsumer(
            ConsumerRunner(
                identity.natsUrl,
                "identity-service-portal-access",
                PracticeEvents.streamSpec,
                ConsumerSettings(PracticeEvents.STREAM, DURABLE, PracticeEvents.PORTAL_ACCESS_CHANGED),
                listener::onEvent,
            ),
        )

    private companion object {
        const val DURABLE = "identity-practice-portal-access-changed"
    }
}
