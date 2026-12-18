package bg.taxfiller.notification.event

import bg.taxfiller.security.rotation.KeyRotationJob
import org.springframework.scheduling.annotation.Scheduled

/**
 * The token key rotation timer (P07): one batch of the re-seal job, then the count of devices per key id (log line and
 * gauge). Only exists when `taxfiller.notification.crypto.reseal-enabled` is true (the default).
 */
class ResealScheduler(
    private val job: KeyRotationJob,
) {
    @Scheduled(
        initialDelayString = "\${taxfiller.notification.crypto.reseal-interval-ms:300000}",
        fixedDelayString = "\${taxfiller.notification.crypto.reseal-interval-ms:300000}",
    )
    fun tick() {
        job.tick()
        job.report()
    }
}
