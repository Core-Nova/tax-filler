package bg.taxfiller.web

import bg.taxfiller.security.rotation.KeyUsage
import bg.taxfiller.security.rotation.KeyUsageSink
import io.micrometer.core.instrument.Gauge
import io.micrometer.core.instrument.MeterRegistry
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicLong

/**
 * The key rotation job's report as gauges (P07): `taxfiller.sealed.rows.old_key` with tags `service` and `source`, the
 * rows still sealed with a key other than the active one. 0 on every source of a service: its old keys can be retired
 * (runbook 5.2). Ids and counts only.
 */
class KeyUsageGauges(
    private val registry: MeterRegistry,
) : KeyUsageSink {
    private val values = ConcurrentHashMap<Pair<String, String>, AtomicLong>()

    override fun record(
        service: String,
        usage: List<KeyUsage>,
    ) {
        usage.forEach { value(service, it.source).set(it.oldRows) }
    }

    private fun value(
        service: String,
        source: String,
    ): AtomicLong =
        values.computeIfAbsent(service to source) {
            val holder = AtomicLong()
            Gauge
                .builder(NAME, holder) { it.get().toDouble() }
                .description("Sealed rows still on an old key id")
                .tag("service", service)
                .tag("source", source)
                .register(registry)
            holder
        }

    companion object {
        const val NAME = "taxfiller.sealed.rows.old_key"
    }
}
