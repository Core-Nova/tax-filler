package bg.taxfiller.work.config

import bg.taxfiller.records.AbsenceProjection
import bg.taxfiller.work.event.DeadlineReminderScheduler
import bg.taxfiller.work.event.WorkEventRecorder
import bg.taxfiller.work.model.DeadlineSteps
import bg.taxfiller.work.model.FeatureFlags
import bg.taxfiller.work.repository.BookingStore
import bg.taxfiller.work.repository.DeadlineAlertStore
import bg.taxfiller.work.repository.JdbcDeadlineAlertStore
import bg.taxfiller.work.repository.MemberCalendar
import bg.taxfiller.work.service.DeadlineReminders
import bg.taxfiller.work.service.RecordCore
import bg.taxfiller.work.service.ResponsibleMember
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.scheduling.annotation.EnableScheduling
import java.time.Clock

/** Reminders of a firm's open deadlines (TX30, flag `firm.deadline_reminders`): the store, the steps, the service and its sweep. */
@Configuration
class DeadlineReminderConfig {
    @Bean
    fun deadlineAlertStore(jdbc: JdbcClient): DeadlineAlertStore = JdbcDeadlineAlertStore(jdbc)

    @Bean
    fun responsibleMember(
        teams: BookingStore,
        members: MemberCalendar,
        absences: AbsenceProjection,
        clock: Clock,
    ): ResponsibleMember = ResponsibleMember(teams, members, absences, clock)

    @Bean
    @Suppress("LongParameterList") // wiring: every collaborator is a bean
    fun deadlineReminders(
        core: RecordCore,
        store: DeadlineAlertStore,
        responsible: ResponsibleMember,
        events: WorkEventRecorder,
        flags: FeatureFlags,
        props: WorkProperties,
    ): DeadlineReminders {
        val steps = DeadlineSteps(props.deadlineReminders.days, props.deadlineReminders.overdueDays)
        return DeadlineReminders(core, store, responsible, events, flags, steps)
    }
}

@Configuration
@EnableScheduling
@ConditionalOnProperty(prefix = "taxfiller.work.automations", name = ["sweep-enabled"], havingValue = "true", matchIfMissing = true)
class DeadlineReminderSchedulingConfig {
    @Bean
    fun deadlineReminderScheduler(reminders: DeadlineReminders): DeadlineReminderScheduler = DeadlineReminderScheduler(reminders)
}
