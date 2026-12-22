package bg.taxfiller.work.config

import bg.taxfiller.work.event.RequestReminderScheduler
import bg.taxfiller.work.model.FeatureFlags
import bg.taxfiller.work.repository.JdbcPortalRequestStore
import bg.taxfiller.work.repository.JdbcRequestReminderStore
import bg.taxfiller.work.repository.PortalDirectory
import bg.taxfiller.work.repository.PortalRequestStore
import bg.taxfiller.work.repository.RequestReminderStore
import bg.taxfiller.work.service.PortalRequestService
import bg.taxfiller.work.service.RecordCore
import bg.taxfiller.work.service.ReminderCadence
import bg.taxfiller.work.service.RequestItemService
import bg.taxfiller.work.service.RequestLineService
import bg.taxfiller.work.service.RequestReminderService
import bg.taxfiller.work.service.ReturnReminderPorts
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.scheduling.annotation.EnableScheduling

/** Scheduled reminders of open document requests (AF09, flag `firm.document_requests`): the store, the cadence, the service and its sweep. */
@Configuration
class RequestReminderConfig {
    @Bean
    fun requestReminderStore(jdbc: JdbcClient): RequestReminderStore = JdbcRequestReminderStore(jdbc)

    @Bean
    @Suppress("LongParameterList") // wiring: every collaborator is a bean
    fun requestReminderService(
        core: RecordCore,
        store: RequestReminderStore,
        items: RequestItemService,
        flags: FeatureFlags,
        props: WorkProperties,
        lines: RequestLineService,
    ): RequestReminderService {
        val cadence = ReminderCadence(props.requestReminders.days, props.requestReminders.repeatDays, props.requestReminders.max)
        return RequestReminderService(core, store, items, flags, cadence, ReturnReminderPorts(lines, props.returns.missingEveryDays))
    }

    @Bean
    fun portalRequestStore(jdbc: JdbcClient): PortalRequestStore = JdbcPortalRequestStore(jdbc)

    @Bean
    fun portalRequestService(
        core: RecordCore,
        directory: PortalDirectory,
        store: PortalRequestStore,
        flags: FeatureFlags,
    ): PortalRequestService = PortalRequestService(core, directory, store, flags)
}

@Configuration
@EnableScheduling
@ConditionalOnProperty(prefix = "taxfiller.work.automations", name = ["sweep-enabled"], havingValue = "true", matchIfMissing = true)
class RequestReminderSchedulingConfig {
    @Bean
    fun requestReminderScheduler(reminders: RequestReminderService): RequestReminderScheduler = RequestReminderScheduler(reminders)
}
