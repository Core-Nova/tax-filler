package bg.taxfiller.notification.config

import bg.taxfiller.messaging.CaseEvents
import bg.taxfiller.messaging.ConsumerRunner
import bg.taxfiller.messaging.ConsumerSettings
import bg.taxfiller.notification.client.RecipientDirectory
import bg.taxfiller.notification.event.CaseMailConsumers
import bg.taxfiller.notification.event.CaseMailListener
import bg.taxfiller.notification.model.CaseMailKind
import bg.taxfiller.notification.model.FeatureFlags
import bg.taxfiller.notification.repository.PreferenceRepository
import bg.taxfiller.notification.service.AccountNoticeService
import bg.taxfiller.notification.service.CaseMailService
import bg.taxfiller.notification.service.EmailDispatchService
import bg.taxfiller.notification.service.LinkBuilder
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

/** Wiring of the accountant-network client e-mails (N12, N13): the service and the listener. */
@Configuration
class CaseMailConfig {
    @Bean
    @Suppress("LongParameterList") // wiring: every collaborator is a bean
    fun caseMailService(
        flags: FeatureFlags,
        directory: RecipientDirectory,
        preferences: PreferenceRepository,
        links: LinkBuilder,
        dispatch: EmailDispatchService,
        notices: AccountNoticeService,
    ): CaseMailService = CaseMailService(flags, directory, preferences, links, dispatch, notices)

    @Bean
    fun caseMailListener(
        json: ObjectMapper,
        service: CaseMailService,
    ): CaseMailListener = CaseMailListener(json, service)
}

/**
 * One durable consumer per [CaseMailKind] on the FILING stream, only with `taxfiller.notification.case-mail.enabled`
 * (off in tests).
 */
@Configuration
@ConditionalOnProperty(prefix = "taxfiller.notification.case-mail", name = ["enabled"], havingValue = "true", matchIfMissing = true)
class CaseMailRuntimeConfig {
    @Bean
    fun caseMailConsumers(
        props: NotificationProperties,
        listener: CaseMailListener,
    ): CaseMailConsumers =
        CaseMailConsumers(
            CaseMailKind.entries.map { kind ->
                ConsumerRunner(
                    props.nats.url,
                    "notification-service-${kind.durable}",
                    CaseEvents.streamSpec,
                    ConsumerSettings(CaseEvents.STREAM, kind.durable, kind.subject),
                ) { listener.onEvent(kind, it) }
            },
        )
}
