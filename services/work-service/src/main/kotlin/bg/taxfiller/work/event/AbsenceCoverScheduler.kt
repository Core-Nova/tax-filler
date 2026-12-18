package bg.taxfiller.work.event

import bg.taxfiller.work.service.AbsenceCoverService
import org.springframework.scheduling.annotation.Scheduled

/** Moves open tasks of members who are away to their cover (AF05); only exists when `taxfiller.work.automations.sweep-enabled` is true (one switch for the service's sweeps). */
class AbsenceCoverScheduler(
    private val cover: AbsenceCoverService,
) {
    @Scheduled(fixedDelayString = "\${taxfiller.work.absence-cover.interval-ms:900000}")
    fun tick() {
        cover.sweep()
    }
}
