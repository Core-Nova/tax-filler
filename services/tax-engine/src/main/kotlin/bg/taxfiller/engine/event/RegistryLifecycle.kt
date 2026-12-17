package bg.taxfiller.engine.event

import bg.taxfiller.engine.service.JurisdictionService
import bg.taxfiller.messaging.OutboxRelay
import org.springframework.boot.ApplicationArguments
import org.springframework.boot.ApplicationRunner
import org.springframework.scheduling.annotation.Scheduled

/** Registers the image's packs once at start (before the service reports ready), see [JurisdictionService]. */
class RegisterImagePacks(
    private val jurisdictions: JurisdictionService,
) : ApplicationRunner {
    override fun run(args: ApplicationArguments) {
        jurisdictions.registerImagePacks()
    }
}

/** Calls the outbox relay on a timer, so the decision records of the admin endpoints reach the AUDIT stream. */
class AuditOutboxScheduler(
    private val relay: OutboxRelay,
) {
    @Scheduled(fixedDelayString = "\${taxfiller.engine.registry.outbox.interval-ms:2000}")
    fun tick() {
        relay.runOnce()
    }
}
