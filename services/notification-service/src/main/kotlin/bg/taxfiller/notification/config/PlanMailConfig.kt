package bg.taxfiller.notification.config

import bg.taxfiller.messaging.BillingEvents
import bg.taxfiller.messaging.ConsumerRunner
import bg.taxfiller.messaging.ConsumerSettings
import bg.taxfiller.notification.client.RecipientDirectory
import bg.taxfiller.notification.event.PlanMailConsumers
import bg.taxfiller.notification.event.PlanMailListener
import bg.taxfiller.notification.mapper.PlanMailMapper
import bg.taxfiller.notification.model.PlanMailKind
import bg.taxfiller.notification.repository.PreferenceRepository
import bg.taxfiller.notification.service.EmailDispatchService
import bg.taxfiller.notification.service.LinkBuilder
import bg.taxfiller.notification.service.PlanMailService
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import java.time.ZoneId

/** Wiring of the paid-plan confirmation e-mails (V14): the mapper, the service and the listener. */
@Configuration
class PlanMailConfig {
    @Bean
    fun planMailMapper(
        links: LinkBuilder,
        props: NotificationProperties,
    ): PlanMailMapper = PlanMailMapper(links::web, ZoneId.of(props.planMail.zone), props.planMail.refundDays)

    @Bean
    fun planMailService(
        directory: RecipientDirectory,
        preferences: PreferenceRepository,
        mapper: PlanMailMapper,
        dispatch: EmailDispatchService,
    ): PlanMailService = PlanMailService(directory, preferences, mapper, dispatch)

    @Bean
    fun planMailListener(
        json: ObjectMapper,
        service: PlanMailService,
    ): PlanMailListener = PlanMailListener(json, service)
}

/**
 * One durable consumer per [PlanMailKind] on the BILLING stream, only with `taxfiller.notification.plan-mail.enabled`
 * (off in tests).
 */
@Configuration
@ConditionalOnProperty(prefix = "taxfiller.notification.plan-mail", name = ["enabled"], havingValue = "true", matchIfMissing = true)
class PlanMailRuntimeConfig {
    @Bean
    fun planMailConsumers(
        props: NotificationProperties,
        listener: PlanMailListener,
    ): PlanMailConsumers =
        PlanMailConsumers(
            PlanMailKind.entries.map { kind ->
                ConsumerRunner(
                    props.nats.url,
                    "notification-service-${kind.durable}",
                    BillingEvents.streamSpec,
                    ConsumerSettings(BillingEvents.STREAM, kind.durable, kind.subject),
                ) { listener.onEvent(kind, it) }
            },
        )
}
