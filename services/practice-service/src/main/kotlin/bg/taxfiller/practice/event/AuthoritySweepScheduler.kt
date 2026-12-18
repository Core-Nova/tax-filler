package bg.taxfiller.practice.event

import bg.taxfiller.practice.service.AuthoritySweepService
import org.springframework.scheduling.annotation.Scheduled

/**
 * Runs the expiry sweep of powers of attorney and KEP certificates (AF33) once a day at 07:00 Europe/Sofia. The sweep
 * is idempotent (`authority_alert`), so a second run, a restart or two replicas send nothing twice. Only exists when
 * `taxfiller.practice.authorities.sweep-enabled` is true (the default); tests call the service.
 */
class AuthoritySweepScheduler(
    private val sweep: AuthoritySweepService,
) {
    @Scheduled(cron = "\${taxfiller.practice.authorities.cron:0 0 7 * * *}", zone = "Europe/Sofia")
    fun tick() {
        sweep.runOnce()
    }
}
