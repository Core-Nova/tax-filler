package bg.taxfiller.web.authz

import bg.taxfiller.security.authz.DecisionMetrics
import bg.taxfiller.security.authz.DecisionSampling
import io.micrometer.core.instrument.Counter
import io.micrometer.core.instrument.MeterRegistry
import org.springframework.boot.context.properties.ConfigurationProperties

/**
 * `taxfiller.audit.decisions`: how access decisions are recorded (PV08). [service] names the deciding service in each
 * record (default `spring.application.name`). The rates sample an owner's allows on their own data: reads default to
 * 0.0 (none kept), writes to 1.0 (all kept). Delegates, staff, services and every deny are always recorded.
 */
@ConfigurationProperties("taxfiller.audit.decisions")
data class DecisionAuditProperties(
    val service: String? = null,
    val ownerReadSampleRate: Double = DecisionSampling.DEFAULT_OWNER_READ_RATE,
    val ownerWriteSampleRate: Double = DecisionSampling.DEFAULT_OWNER_WRITE_RATE,
) {
    fun sampling(): DecisionSampling = DecisionSampling(ownerReadSampleRate, ownerWriteSampleRate)
}

/**
 * Counter `taxfiller.authz.decision.records` with tags `service` and `outcome` (`recorded`, `sampled_out`, `lost`), so
 * a dashboard sees records that never reached the audit trail.
 */
class MicrometerDecisionMetrics(
    registry: MeterRegistry,
    service: String,
) : DecisionMetrics {
    private val recorded = counter(registry, service, "recorded")
    private val sampledOut = counter(registry, service, "sampled_out")
    private val lost = counter(registry, service, "lost")

    override fun recorded() = recorded.increment()

    override fun sampledOut() = sampledOut.increment()

    override fun lost() = lost.increment()

    private companion object {
        const val NAME = "taxfiller.authz.decision.records"

        fun counter(
            registry: MeterRegistry,
            service: String,
            outcome: String,
        ): Counter =
            Counter
                .builder(NAME)
                .description("Access decision records by outcome")
                .tag("service", service)
                .tag("outcome", outcome)
                .register(registry)
    }
}
