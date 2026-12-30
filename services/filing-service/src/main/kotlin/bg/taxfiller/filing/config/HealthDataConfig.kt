package bg.taxfiller.filing.config

import bg.taxfiller.filing.client.BundledPacks
import bg.taxfiller.filing.client.PackHealthData
import bg.taxfiller.filing.event.ConsentDecidedConsumer
import bg.taxfiller.filing.event.ConsentDecidedListener
import bg.taxfiller.filing.event.HealthErasureEventRecorder
import bg.taxfiller.filing.event.OutboxHealthErasureEventRecorder
import bg.taxfiller.filing.model.HealthDataCatalogue
import bg.taxfiller.filing.repository.OutboxRepository
import bg.taxfiller.filing.service.HealthConsentService
import bg.taxfiller.messaging.ConsumerRunner
import bg.taxfiller.messaging.ConsumerSettings
import bg.taxfiller.messaging.IdentityEvents
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import java.time.Clock

/**
 * Wiring of the health-data consent (V13): the health keys of each pack as the pack marks them (V35, [PackHealthData] on
 * the bundled packs), and the durable consumer of `user.consent_decided` on the IDENTITY stream (off when
 * `taxfiller.filing.consumer-enabled` is false, as in tests).
 */
@Configuration
class HealthDataConfig {
    @Bean
    fun healthDataCatalogue(packs: BundledPacks): HealthDataCatalogue = PackHealthData(packs)

    @Bean
    fun healthErasureEventRecorder(
        outbox: OutboxRepository,
        json: ObjectMapper,
        clock: Clock,
    ): HealthErasureEventRecorder = OutboxHealthErasureEventRecorder(outbox, json, clock)

    @Bean
    fun consentDecidedListener(
        json: ObjectMapper,
        service: HealthConsentService,
    ): ConsentDecidedListener = ConsentDecidedListener(json, service)

    @Bean
    fun consentDecidedConsumer(
        props: FilingProperties,
        listener: ConsentDecidedListener,
    ): ConsentDecidedConsumer =
        ConsentDecidedConsumer(
            props.consumerEnabled,
            ConsumerRunner(
                props.natsUrl,
                "filing-service-consent",
                IdentityEvents.streamSpec,
                ConsumerSettings(IdentityEvents.STREAM, "${props.consumerPrefix}-consent-decided", CONSENT_DECIDED),
                listener::onEvent,
            ),
        )

    private companion object {
        /** identity-service's subject (contracts/asyncapi/events.yaml `userConsentDecided`). */
        const val CONSENT_DECIDED = "user.consent_decided"
    }
}
