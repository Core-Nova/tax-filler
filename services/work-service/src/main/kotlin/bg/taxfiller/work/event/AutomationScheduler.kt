package bg.taxfiller.work.event

import bg.taxfiller.work.service.AutomationEngine
import org.springframework.scheduling.annotation.Scheduled

/** Fires automation runs whose day has come. Only exists when `taxfiller.work.automations.sweep-enabled` is true. */
class AutomationScheduler(
    private val engine: AutomationEngine,
    private val batchSize: Int,
) {
    @Scheduled(fixedDelayString = "\${taxfiller.work.automations.interval-ms:60000}")
    fun tick() {
        while (engine.sweep(batchSize) == batchSize) {
            // a full batch: more may be due
        }
    }
}
