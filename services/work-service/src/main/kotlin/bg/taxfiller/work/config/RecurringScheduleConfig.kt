package bg.taxfiller.work.config

import bg.taxfiller.work.event.EngagementEventsListener
import bg.taxfiller.work.event.RecurringScheduler
import bg.taxfiller.work.repository.EngagementProjection
import bg.taxfiller.work.repository.JdbcEngagementProjection
import bg.taxfiller.work.service.EngagementEventsService
import bg.taxfiller.work.service.FirmTransactions
import bg.taxfiller.work.service.RecordCore
import bg.taxfiller.work.service.RecurringJobGenerator
import bg.taxfiller.work.service.RecurringPorts
import bg.taxfiller.work.service.RecurringSchedule
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.scheduling.annotation.EnableScheduling

/** The recurring jobs made by themselves (TX04, flag `firm.recurring_schedule`): the engagements known from events and the sweep. */
@Configuration
class RecurringScheduleConfig {
    @Bean
    fun engagementProjection(jdbc: JdbcClient): EngagementProjection = JdbcEngagementProjection(jdbc)

    @Bean
    fun engagementEventsListener(
        projection: EngagementProjection,
        transactions: FirmTransactions,
        json: ObjectMapper,
    ): EngagementEventsListener = EngagementEventsListener(EngagementEventsService(projection, transactions), json)

    @Bean
    fun recurringSchedule(
        core: RecordCore,
        ports: RecurringPorts,
        generator: RecurringJobGenerator,
    ): RecurringSchedule = RecurringSchedule(core, ports, generator)
}

@Configuration
@EnableScheduling
@ConditionalOnProperty(prefix = "taxfiller.work.automations", name = ["sweep-enabled"], havingValue = "true", matchIfMissing = true)
class RecurringSchedulingConfig {
    @Bean
    fun recurringScheduler(schedule: RecurringSchedule): RecurringScheduler = RecurringScheduler(schedule)
}
