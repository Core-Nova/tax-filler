package bg.taxfiller.work.event

import bg.taxfiller.messaging.EngagementChanged
import bg.taxfiller.messaging.Event
import bg.taxfiller.work.service.EngagementEventsService
import bg.taxfiller.work.service.RecurringSchedule
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.scheduling.annotation.Scheduled

/** Makes the recurring jobs ahead (TX04); only exists when `taxfiller.work.automations.sweep-enabled` is true (one switch for the service's sweeps). */
class RecurringScheduler(
    private val schedule: RecurringSchedule,
) {
    /** Every six hours: jobs are made weeks ahead, so a pass that found tax-engine away costs nothing. */
    @Scheduled(
        initialDelayString = "\${taxfiller.work.recurring.initial-delay-ms:60000}",
        fixedDelayString = "\${taxfiller.work.recurring.interval-ms:21600000}",
    )
    fun tick() {
        schedule.sweep()
    }
}

/** practice-service's `practice.engagement.created.v1` and `.ended.v1` into the engagement projection (TX04). */
class EngagementEventsListener(
    private val engagements: EngagementEventsService,
    private val json: ObjectMapper,
) {
    fun onCreated(event: Event) {
        engagements.started(json.readValue(event.data, EngagementChanged::class.java))
    }

    fun onEnded(event: Event) {
        engagements.ended(json.readValue(event.data, EngagementChanged::class.java))
    }
}
