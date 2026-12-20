package bg.taxfiller.notification.config

import bg.taxfiller.messaging.CaseEvents
import bg.taxfiller.messaging.ConsumerRunner
import bg.taxfiller.messaging.ConsumerSettings
import bg.taxfiller.notification.client.RecipientDirectory
import bg.taxfiller.notification.event.DraftExpiryMailConsumer
import bg.taxfiller.notification.event.DraftExpiryMailListener
import bg.taxfiller.notification.model.DraftExpiryMail
import bg.taxfiller.notification.repository.PreferenceRepository
import bg.taxfiller.notification.service.DraftExpiryMailService
import bg.taxfiller.notification.service.EmailDispatchService
import bg.taxfiller.notification.service.LinkBuilder
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

/** V17: wiring of the unfinished-return deletion warning (filing-service's `case.draft_expiring`). */
@Configuration
class DraftExpiryMailConfig {
    @Bean
    fun draftExpiryMailService(
        directory: RecipientDirectory,
        preferences: PreferenceRepository,
        links: LinkBuilder,
        dispatch: EmailDispatchService,
    ): DraftExpiryMailService = DraftExpiryMailService(directory, preferences, links, dispatch)

    @Bean
    fun draftExpiryMailListener(
        json: ObjectMapper,
        service: DraftExpiryMailService,
    ): DraftExpiryMailListener = DraftExpiryMailListener(json, service)
}

/** The durable consumer (`notification-case-draft-expiring`), only with `taxfiller.notification.draft-mail.enabled` (off in tests). */
@Configuration
@ConditionalOnProperty(prefix = "taxfiller.notification.draft-mail", name = ["enabled"], havingValue = "true", matchIfMissing = true)
class DraftExpiryMailRuntimeConfig {
    @Bean
    fun draftExpiryMailConsumer(
        props: NotificationProperties,
        listener: DraftExpiryMailListener,
    ): DraftExpiryMailConsumer =
        DraftExpiryMailConsumer(
            ConsumerRunner(
                props.nats.url,
                "notification-service-${DraftExpiryMail.DURABLE}",
                CaseEvents.streamSpec,
                ConsumerSettings(CaseEvents.STREAM, "notification-case-draft-expiring", DraftExpiryMail.SUBJECT),
                listener::onEvent,
            ),
        )
}
