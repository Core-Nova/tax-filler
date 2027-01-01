package bg.taxfiller.web.tracing

import org.springframework.boot.SpringApplication
import org.springframework.boot.env.EnvironmentPostProcessor
import org.springframework.core.env.ConfigurableEnvironment
import org.springframework.core.env.MapPropertySource

/**
 * C20: tracing is on only where an OTLP endpoint is configured, so tests and runs without a collector are unchanged.
 *
 * The endpoint is Spring Boot's `management.otlp.tracing.endpoint` (env `MANAGEMENT_OTLP_TRACING_ENDPOINT`, the full
 * traces URL), else the OpenTelemetry SDK's standard `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT` (full URL) or
 * `OTEL_EXPORTER_OTLP_ENDPOINT` (base URL; `/v1/traces` is appended), the variable the BFF reads as well. With an
 * endpoint, sampling (`management.tracing.sampling.probability`) defaults to the standard `OTEL_TRACES_SAMPLER_ARG`,
 * else 1.0 (every trace).
 * Without one, `management.tracing.enabled` defaults to false (no exporter) and the tracer's auto-configuration is
 * excluded (no Tracer bean): no spans, no trace ids in the log context, observations feed metrics only, as before
 * tracing existed. Setting `management.tracing.enabled=true` keeps the tracer (spans and log ids, nothing exported). All of
 * this is the lowest-priority source, so anything a service or the deployment sets wins. Details:
 * docs/engineering/tracing.md.
 */
class TracingEnvironment : EnvironmentPostProcessor {
    override fun postProcessEnvironment(
        environment: ConfigurableEnvironment,
        application: SpringApplication,
    ) {
        environment.propertySources.addLast(MapPropertySource(SOURCE, defaults(environment)))
    }

    companion object {
        const val SOURCE = "taxfillerTracingDefaults"
        const val ENDPOINT = "management.otlp.tracing.endpoint"
        const val ENABLED = "management.tracing.enabled"
        const val PROBABILITY = "management.tracing.sampling.probability"
        const val EXCLUDE = "spring.autoconfigure.exclude"

        /** Spring Boot's tracer set-up (OpenTelemetry bridge, Micrometer handlers): left out while tracing is off. */
        val TRACER_AUTO_CONFIGURATIONS =
            listOf(
                "org.springframework.boot.actuate.autoconfigure.tracing.OpenTelemetryTracingAutoConfiguration",
                "org.springframework.boot.actuate.autoconfigure.tracing.MicrometerTracingAutoConfiguration",
                // with no Tracer bean at all, observations feed metrics only (a no-op tracer would still make Spring Boot
                // wrap the metrics handler in a tracing-aware one that needs the excluded tracing handler)
                "org.springframework.boot.actuate.autoconfigure.tracing.NoopTracerAutoConfiguration",
            )
        private const val TRACES_PATH = "/v1/traces"

        /** The defaults for this environment: an endpoint and full sampling, or tracing off. */
        fun defaults(environment: ConfigurableEnvironment): Map<String, Any> {
            val endpoint = endpoint(environment) ?: return off(environment)
            val probability = environment.getProperty("OTEL_TRACES_SAMPLER_ARG")?.trim()?.toDoubleOrNull() ?: 1.0
            return mapOf(ENDPOINT to endpoint, PROBABILITY to probability.coerceIn(0.0, 1.0).toString())
        }

        private fun off(environment: ConfigurableEnvironment): Map<String, Any> {
            if (environment.getProperty(ENABLED)?.trim() == "true") return emptyMap()
            return mapOf(ENABLED to "false", EXCLUDE to TRACER_AUTO_CONFIGURATIONS.joinToString(","))
        }

        /** The OTLP traces URL, or null when none is configured (blank counts as none). */
        fun endpoint(environment: ConfigurableEnvironment): String? {
            environment.getProperty(ENDPOINT)?.takeIf { it.isNotBlank() }?.let { return it.trim() }
            environment
                .getProperty("OTEL_EXPORTER_OTLP_TRACES_ENDPOINT")
                ?.takeIf { it.isNotBlank() }
                ?.let { return it.trim() }
            val base = environment.getProperty("OTEL_EXPORTER_OTLP_ENDPOINT")?.trim()
            return if (base.isNullOrEmpty()) null else base.trimEnd('/') + TRACES_PATH
        }
    }
}
