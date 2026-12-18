package bg.taxfiller.web.metrics

import org.springframework.boot.SpringApplication
import org.springframework.boot.context.properties.bind.Bindable
import org.springframework.boot.context.properties.bind.Binder
import org.springframework.boot.env.EnvironmentPostProcessor
import org.springframework.core.Ordered
import org.springframework.core.env.ConfigurableEnvironment
import org.springframework.core.env.MapPropertySource

/**
 * Y12: every service that uses this library serves `/actuator/prometheus` on the port of its health checks, which the
 * ServiceMonitor `taxfiller-spring-services` (deploy/platform/monitoring/monitors.yaml) scrapes.
 *
 * - `prometheus` is added to `management.endpoints.web.exposure.include`, whatever list the service names (health,info
 *   in each application.yml): a source of the highest priority holds the service's own list plus `prometheus`. Nothing
 *   else is exposed. `management.endpoints.web.exposure.exclude=prometheus` still wins (Spring's rule).
 * - Defaults of the lowest priority (a service or the deployment may override them): the common tag `service`
 *   (`spring.application.name`) and a small set of SLO buckets on `http.server.requests`, enough for the p95 panels and
 *   the latency alert (threshold 1.5 s) without the ~70 buckets of a full percentile histogram.
 * - `taxfiller.metrics.prometheus.enabled=false` turns all of this off (the registry stays on the class path, unexposed).
 *
 * The tag guard that keeps personal data and unbounded values out of the tags is [MetricTagGuard]. Rules:
 * deploy/platform/monitoring/README.md, "What a service's metrics may carry".
 */
class MetricsEnvironment :
    EnvironmentPostProcessor,
    Ordered {
    override fun getOrder(): Int = Ordered.LOWEST_PRECEDENCE

    override fun postProcessEnvironment(
        environment: ConfigurableEnvironment,
        application: SpringApplication,
    ) {
        if (environment.getProperty(ENABLED)?.trim() == "false") return
        environment.propertySources.addFirst(MapPropertySource(EXPOSURE_SOURCE, exposure(environment)))
        environment.propertySources.addLast(MapPropertySource(DEFAULTS_SOURCE, DEFAULTS))
    }

    companion object {
        const val ENABLED = "taxfiller.metrics.prometheus.enabled"
        const val EXPOSURE_SOURCE = "taxfillerMetricsExposure"
        const val DEFAULTS_SOURCE = "taxfillerMetricsDefaults"
        const val INCLUDE = "management.endpoints.web.exposure.include"
        const val ENDPOINT = "prometheus"

        /** Bucket bounds of `http.server.requests` (seconds in Prometheus: 0.05 ... 5); 1.5 s is the alert's threshold. */
        const val SLO_BUCKETS = "50ms,100ms,250ms,500ms,1s,1500ms,2500ms,5s"

        val DEFAULTS: Map<String, Any> =
            mapOf(
                "management.metrics.tags.service" to "\${spring.application.name:unknown}",
                "management.metrics.distribution.slo.http.server.requests" to SLO_BUCKETS,
            )

        /** The exposure list of this environment with `prometheus` added (Spring's default list is `health`). */
        fun exposure(environment: ConfigurableEnvironment): Map<String, Any> {
            val current =
                Binder
                    .get(environment)
                    .bind(INCLUDE, Bindable.listOf(String::class.java))
                    .orElse(listOf("health"))
                    .map { it.trim() }
                    .filter { it.isNotEmpty() }
            if ("*" in current || ENDPOINT in current) return mapOf(INCLUDE to current.joinToString(","))
            return mapOf(INCLUDE to (current + ENDPOINT).joinToString(","))
        }
    }
}
