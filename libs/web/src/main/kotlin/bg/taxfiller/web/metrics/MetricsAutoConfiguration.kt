package bg.taxfiller.web.metrics

import io.micrometer.core.instrument.config.MeterFilter
import org.springframework.boot.autoconfigure.AutoConfiguration
import org.springframework.boot.autoconfigure.condition.ConditionalOnClass
import org.springframework.context.annotation.Bean
import org.springframework.core.Ordered
import org.springframework.core.annotation.Order

/**
 * Y12: the tag guard on every meter registry of the service (Spring Boot applies each `MeterFilter` bean to each
 * registry, Prometheus included). First in line, so the guarded values are what the uri-tag limit
 * (`management.metrics.web.server.max-uri-tags`, 100) counts. The endpoint itself: [MetricsEnvironment].
 */
@AutoConfiguration
@ConditionalOnClass(MeterFilter::class)
class MetricsAutoConfiguration {
    @Bean
    @Order(Ordered.HIGHEST_PRECEDENCE)
    fun metricTagGuard(): MeterFilter = MetricTagGuard()
}
