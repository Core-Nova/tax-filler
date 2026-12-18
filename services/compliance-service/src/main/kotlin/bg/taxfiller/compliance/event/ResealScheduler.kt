package bg.taxfiller.compliance.event

import bg.taxfiller.security.rotation.KeyRotationJob
import org.springframework.scheduling.annotation.Scheduled

/**
 * The key rotation timer (P07): one batch of the re-seal job, then the count of rows per key id (log line and gauge).
 * Only exists when `taxfiller.compliance.crypto.reseal-enabled` is true (the default).
 */
class ResealScheduler(
    private val job: KeyRotationJob,
) {
    @Scheduled(
        initialDelayString = "\${taxfiller.compliance.crypto.reseal-interval-ms:300000}",
        fixedDelayString = "\${taxfiller.compliance.crypto.reseal-interval-ms:300000}",
    )
    fun tick() {
        job.tick()
        job.report()
    }
}
