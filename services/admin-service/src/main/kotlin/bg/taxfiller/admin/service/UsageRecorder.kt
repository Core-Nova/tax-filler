package bg.taxfiller.admin.service

import bg.taxfiller.admin.model.UsageEvent
import bg.taxfiller.admin.repository.ProcessedEventStore
import bg.taxfiller.admin.repository.UsageCounterWriter
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.time.Duration
import java.time.ZoneId

/**
 * Counts an event once: the event id and the counter increments commit together, so a crash never leaves an
 * id without its count or the other way round. The day is the calendar day of `occurredAt` in Europe/Sofia.
 */
@Transactional
class UsageRecorder(
    private val seen: ProcessedEventStore,
    private val counters: UsageCounterWriter,
    private val clock: Clock,
    private val zone: ZoneId = SOFIA,
) {
    /** False when the event was counted before. */
    fun record(event: UsageEvent): Boolean {
        if (!seen.markSeen(event.eventId, clock.instant())) return false
        val day = event.occurredAt.atZone(zone).toLocalDate()
        event.counts.forEach { counters.add(day, it.metric.key, if (it.metric.hasTaxYear) it.taxYear else null, it.amount) }
        return true
    }

    /** Forgets ids older than [RETENTION]; redeliveries come within the 7 day stream retention, so 8 days is safe. */
    fun purge(): Int = seen.purgeBefore(clock.instant().minus(RETENTION))

    companion object {
        val SOFIA: ZoneId = ZoneId.of("Europe/Sofia")
        val RETENTION: Duration = Duration.ofDays(8)
    }
}
