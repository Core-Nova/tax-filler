package bg.taxfiller.filing.config

import bg.taxfiller.filing.FilingProperties
import bg.taxfiller.filing.event.ErasureEventRecorder
import bg.taxfiller.filing.event.OutboxErasureEventRecorder
import bg.taxfiller.filing.event.UserDeletedConsumer
import bg.taxfiller.filing.event.UserDeletedListener
import bg.taxfiller.filing.repository.OutboxRepository
import bg.taxfiller.filing.service.UserErasureService
import bg.taxfiller.messaging.ConsumerRunner
import bg.taxfiller.messaging.ConsumerSettings
import bg.taxfiller.messaging.ErasureEvents
import bg.taxfiller.messaging.IdentityEvents
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

/** Wiring of the erasure of a deleted account (I16). */
@Configuration
class ErasureConfig {
    @Bean
    fun erasureEventRecorder(
        outbox: OutboxRepository,
        json: ObjectMapper,
    ): ErasureEventRecorder = OutboxErasureEventRecorder(outbox, json)

    @Bean
    fun userDeletedListener(
        json: ObjectMapper,
        service: UserErasureService,
    ): UserDeletedListener = UserDeletedListener(json, service)

    @Bean
    fun userDeletedConsumer(
        props: FilingProperties,
        listener: UserDeletedListener,
    ): UserDeletedConsumer =
        UserDeletedConsumer(
            props.consumerEnabled,
            ConsumerRunner(
                props.natsUrl,
                "filing-service-erasure",
                IdentityEvents.streamSpec,
                ConsumerSettings(ErasureEvents.STREAM, "${props.consumerPrefix}-user-deleted", ErasureEvents.USER_DELETED),
                listener::onEvent,
            ),
        )
}
