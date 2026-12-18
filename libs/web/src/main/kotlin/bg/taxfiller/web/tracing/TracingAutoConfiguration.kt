package bg.taxfiller.web.tracing

import io.opentelemetry.sdk.trace.export.SpanExporter
import org.springframework.beans.factory.config.BeanPostProcessor
import org.springframework.boot.autoconfigure.AutoConfiguration
import org.springframework.boot.autoconfigure.condition.ConditionalOnClass
import org.springframework.context.annotation.Import

/** C20: every span exporter bean (the OTLP one Spring Boot creates when an endpoint is set) exports redacted spans. */
@AutoConfiguration
@ConditionalOnClass(SpanExporter::class)
@Import(RedactingExporterPostProcessor::class)
class TracingAutoConfiguration

/** Wraps each [SpanExporter] bean in a [RedactingSpanExporter]. */
class RedactingExporterPostProcessor : BeanPostProcessor {
    override fun postProcessAfterInitialization(
        bean: Any,
        beanName: String,
    ): Any = if (bean is SpanExporter && bean !is RedactingSpanExporter) RedactingSpanExporter(bean) else bean
}
