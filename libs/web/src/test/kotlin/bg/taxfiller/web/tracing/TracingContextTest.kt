package bg.taxfiller.web.tracing

import bg.taxfiller.web.TestApp
import bg.taxfiller.web.TokenConfig
import io.micrometer.tracing.Tracer
import io.opentelemetry.sdk.common.CompletableResultCode
import io.opentelemetry.sdk.trace.SdkTracerProvider
import io.opentelemetry.sdk.trace.data.SpanData
import io.opentelemetry.sdk.trace.export.SpanExporter
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.slf4j.MDC
import org.springframework.beans.factory.ObjectProvider
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.actuate.observability.AutoConfigureObservability
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Import
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.get
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.TimeUnit

/** Collects what would be sent to the collector (Spring Boot hands every SpanExporter bean to its span processor). */
class CollectingExporter : SpanExporter {
    val spans = CopyOnWriteArrayList<SpanData>()

    override fun export(spans: Collection<SpanData>): CompletableResultCode {
        this.spans += spans
        return CompletableResultCode.ofSuccess()
    }

    override fun flush(): CompletableResultCode = CompletableResultCode.ofSuccess()

    override fun shutdown(): CompletableResultCode = CompletableResultCode.ofSuccess()
}

@TestConfiguration
class CollectingExporterConfig {
    val collector = CollectingExporter()

    @Bean
    fun collectingExporter(): SpanExporter = collector
}

/** C20: a service with an OTLP endpoint traces, logs the trace id and exports only redacted spans. */
@SpringBootTest(
    classes = [TestApp::class],
    properties = [
        "taxfiller.security.public-paths=/open/**,/boom",
        "spring.application.name=test-service",
        "taxfiller.web.api-prefix=",
        // nothing listens there; the test reads the spans from the collecting exporter
        "OTEL_EXPORTER_OTLP_ENDPOINT=http://127.0.0.1:9",
    ],
)
@AutoConfigureObservability(metrics = false)
@AutoConfigureMockMvc
@Import(TokenConfig::class, CollectingExporterConfig::class)
class TracingContextTest {
    @Autowired lateinit var mvc: MockMvc

    @Autowired lateinit var tracer: Tracer

    @Autowired lateinit var exporters: List<SpanExporter>

    @Autowired lateinit var provider: SdkTracerProvider

    @Autowired lateinit var collecting: CollectingExporterConfig

    @Test
    fun `every exporter bean is wrapped, the OTLP one included`() {
        assertTrue(exporters.size >= 2)
        assertTrue(exporters.all { it is RedactingSpanExporter })
    }

    @Test
    fun `the log context carries the trace and span id`() {
        val span = tracer.nextSpan().name("work").start()
        tracer.withSpan(span).use {
            assertEquals(span.context().traceId(), MDC.get("traceId"))
            assertEquals(span.context().spanId(), MDC.get("spanId"))
        }
        span.end()
    }

    @Test
    fun `a request joins the caller's trace and its span has no query string or exception message`() {
        val traceId = "4bf92f3577b34da6a3ce929d0e0e4736"
        mvc
            .get("/boom?term=private-value") { header("traceparent", "00-$traceId-00f067aa0ba902b7-01") }
            .andExpect { status { is5xxServerError() } }
        provider.forceFlush().join(5, TimeUnit.SECONDS)

        val collected = collecting.collector.spans
        val server = collected.first { it.traceId == traceId }
        assertEquals("00f067aa0ba902b7", server.parentSpanId)
        assertFalse(collected.toString().contains("private-value"))
        assertFalse(collected.toString().contains("hunter2"))
    }
}

/** C20: without an endpoint a service traces nothing, even with observability on (as outside tests). */
@SpringBootTest(
    classes = [TestApp::class],
    properties = [
        "spring.application.name=test-service",
        "taxfiller.security.public-paths=/open/**",
        "taxfiller.web.api-prefix=",
    ],
)
@AutoConfigureObservability
@AutoConfigureMockMvc
@Import(TokenConfig::class)
class TracingOffTest {
    @Autowired lateinit var tracer: ObjectProvider<Tracer>

    @Autowired lateinit var mvc: MockMvc

    @Autowired lateinit var exporters: ObjectProvider<SpanExporter>

    @Test
    fun `no exporter, no tracer, and requests are served as before`() {
        assertTrue(exporters.toList().isEmpty())
        assertNull(tracer.getIfAvailable())
        mvc.get("/open/ping").andExpect { status { isOk() } }
        assertNull(MDC.get("traceId"))
    }
}
