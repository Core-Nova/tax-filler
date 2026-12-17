package bg.taxfiller.notification.config

import bg.taxfiller.messaging.ConsumerRunner
import bg.taxfiller.messaging.ConsumerSettings
import bg.taxfiller.notification.event.AccountEventConsumers
import bg.taxfiller.notification.event.AccountEventListener
import bg.taxfiller.notification.mapper.AccountEventMapper
import bg.taxfiller.notification.model.AccountEventKind
import bg.taxfiller.notification.service.AccountNoticeService
import bg.taxfiller.notification.service.DeliveryService
import bg.taxfiller.notification.service.NoticeRequestService
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

/** Wiring of the notices to a person's own account (O05): mapper, service and listener. */
@Configuration
class AccountEventConfig {
    @Bean
    fun accountEventMapper(): AccountEventMapper = AccountEventMapper()

    @Bean
    fun accountNoticeService(
        requests: NoticeRequestService,
        deliveries: DeliveryService,
    ): AccountNoticeService = AccountNoticeService(requests, deliveries)

    @Bean
    fun accountEventListener(
        json: ObjectMapper,
        mapper: AccountEventMapper,
        service: AccountNoticeService,
    ): AccountEventListener = AccountEventListener(json, mapper, service)
}

/** One durable consumer per [AccountEventKind], only with `taxfiller.notification.account-events.enabled` (off in tests). */
@Configuration
@ConditionalOnProperty(prefix = "taxfiller.notification.account-events", name = ["enabled"], havingValue = "true", matchIfMissing = true)
class AccountEventRuntimeConfig {
    @Bean
    fun accountEventConsumers(
        props: NotificationProperties,
        listener: AccountEventListener,
    ): AccountEventConsumers =
        AccountEventConsumers(
            AccountEventKind.entries.map { kind ->
                ConsumerRunner(
                    props.nats.url,
                    "notification-service-${kind.durable}",
                    kind.stream,
                    ConsumerSettings(kind.stream.name, kind.durable, kind.subject),
                ) { listener.onEvent(kind, it) }
            },
        )
}
