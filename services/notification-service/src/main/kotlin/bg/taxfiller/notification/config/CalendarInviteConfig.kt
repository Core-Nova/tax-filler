package bg.taxfiller.notification.config

import bg.taxfiller.messaging.ConsumerRunner
import bg.taxfiller.messaging.ConsumerSettings
import bg.taxfiller.messaging.NotifyContract
import bg.taxfiller.notification.client.RecipientDirectory
import bg.taxfiller.notification.event.CalendarInviteConsumer
import bg.taxfiller.notification.event.CalendarInviteListener
import bg.taxfiller.notification.model.FeatureFlags
import bg.taxfiller.notification.repository.PreferenceRepository
import bg.taxfiller.notification.service.CalendarInviteService
import bg.taxfiller.notification.service.EmailDispatchService
import bg.taxfiller.notification.service.IcsWriter
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import java.time.Clock

/** Wiring of the meeting invitations (AF16): the `.ics` writer, the service and the listener. */
@Configuration
class CalendarInviteConfig {
    @Bean
    fun icsWriter(): IcsWriter = IcsWriter()

    @Bean
    @Suppress("LongParameterList") // wiring: every collaborator is a bean
    fun calendarInviteService(
        flags: FeatureFlags,
        directory: RecipientDirectory,
        preferences: PreferenceRepository,
        ics: IcsWriter,
        dispatch: EmailDispatchService,
        clock: Clock,
    ): CalendarInviteService = CalendarInviteService(flags, directory, preferences, ics, dispatch, clock)

    @Bean
    fun calendarInviteListener(
        json: ObjectMapper,
        service: CalendarInviteService,
    ): CalendarInviteListener = CalendarInviteListener(json, service)
}

/** The durable consumer runs only with `taxfiller.notification.calendar-invites.enabled` (on by default, off in tests). */
@Configuration
@ConditionalOnProperty(prefix = "taxfiller.notification.calendar-invites", name = ["enabled"], havingValue = "true", matchIfMissing = true)
class CalendarInviteRuntimeConfig {
    @Bean
    fun calendarInviteConsumer(
        props: NotificationProperties,
        listener: CalendarInviteListener,
    ): CalendarInviteConsumer =
        CalendarInviteConsumer(
            ConsumerRunner(
                props.nats.url,
                "notification-service-calendar-invites",
                NotifyContract.streamSpec,
                ConsumerSettings(NotifyContract.STREAM, "notification-calendar-invite", NotifyContract.CALENDAR_INVITE),
                listener::onEvent,
            ),
        )
}
