package bg.taxfiller.web.tracing

import io.opentelemetry.api.trace.Span
import io.opentelemetry.api.trace.StatusCode
import io.opentelemetry.sdk.common.CompletableResultCode
import io.opentelemetry.sdk.trace.SdkTracerProvider
import io.opentelemetry.sdk.trace.data.SpanData
import io.opentelemetry.sdk.trace.export.SimpleSpanProcessor
import io.opentelemetry.sdk.trace.export.SpanExporter
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertSame
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.boot.SpringApplication
import org.springframework.mock.env.MockEnvironment

class TracingTest {
    private fun processed(vararg pairs: Pair<String, String>): MockEnvironment {
        val env = MockEnvironment()
        pairs.forEach { (k, v) -> env.setProperty(k, v) }
        TracingEnvironment().postProcessEnvironment(env, SpringApplication())
        return env
    }

    @Test
    fun `without an endpoint tracing is off and nothing is exported`() {
        val env = processed()
        assertEquals("false", env.getProperty(TracingEnvironment.ENABLED))
        assertEquals(
            TracingEnvironment.TRACER_AUTO_CONFIGURATIONS.joinToString(","),
            env.getProperty(TracingEnvironment.EXCLUDE),
        )
        assertNull(env.getProperty(TracingEnvironment.ENDPOINT))
    }

    @Test
    fun `a blank endpoint counts as none`() {
        assertEquals("false", processed("OTEL_EXPORTER_OTLP_ENDPOINT" to " ").getProperty(TracingEnvironment.ENABLED))
    }

    @Test
    fun `the standard base endpoint gets the traces path and full sampling`() {
        val env = processed("OTEL_EXPORTER_OTLP_ENDPOINT" to "http://otel-collector:4318/")
        assertEquals("http://otel-collector:4318/v1/traces", env.getProperty(TracingEnvironment.ENDPOINT))
        assertEquals("1.0", env.getProperty(TracingEnvironment.PROBABILITY))
        assertNull(env.getProperty(TracingEnvironment.ENABLED))
    }

    @Test
    fun `Spring's own endpoint and a configured sampling rate win`() {
        val env =
            processed(
                TracingEnvironment.ENDPOINT to "http://collector:4318/v1/traces",
                "OTEL_EXPORTER_OTLP_ENDPOINT" to "http://other:4318",
                TracingEnvironment.PROBABILITY to "0.1",
            )
        assertEquals("http://collector:4318/v1/traces", env.getProperty(TracingEnvironment.ENDPOINT))
        assertEquals("0.1", env.getProperty(TracingEnvironment.PROBABILITY))
    }

    @Test
    fun `the standard sampler argument sets the default sampling, clamped to 0 to 1`() {
        val base = "OTEL_EXPORTER_OTLP_ENDPOINT" to "http://c:4318"
        assertEquals("0.25", processed(base, "OTEL_TRACES_SAMPLER_ARG" to "0.25").getProperty(TracingEnvironment.PROBABILITY))
        assertEquals("1.0", processed(base, "OTEL_TRACES_SAMPLER_ARG" to "7").getProperty(TracingEnvironment.PROBABILITY))
        assertEquals("1.0", processed(base, "OTEL_TRACES_SAMPLER_ARG" to "x").getProperty(TracingEnvironment.PROBABILITY))
    }

    @Test
    fun `a service that turns tracing on explicitly keeps it on`() {
        val env = processed(TracingEnvironment.ENABLED to "true")
        assertEquals("true", env.getProperty(TracingEnvironment.ENABLED))
        assertNull(env.getProperty(TracingEnvironment.EXCLUDE))
    }

    @Test
    fun `URL attributes lose their query string and private attributes are dropped`() {
        val span =
            exported { span ->
                span.setAttribute("http.url", "http://filing:8084/v1/cases/abc?term=private-value#x")
                span.setAttribute("uri", "/v1/cases/{id}")
                span.setAttribute("method", "GET")
                span.setAttribute("status", 200L)
                span.setAttribute("http.request.header.authorization", "Bearer x")
                span.setAttribute("url.query", "term=private-value")
                span.setAttribute("spring.security.principal", "someone")
                span.setAttribute("client.address", "10.0.0.1")
            }

        val attributes = span.attributes.asMap().mapKeys { it.key.key }
        assertEquals(
            mapOf(
                "http.url" to "http://filing:8084/v1/cases/abc",
                "uri" to "/v1/cases/{id}",
                "method" to "GET",
                "status" to 200L,
            ),
            attributes,
        )
    }

    @Test
    fun `an error keeps its type but neither its message nor its stack`() {
        val span =
            exported { span ->
                span.recordException(IllegalArgumentException("value private-value is invalid"))
                span.setStatus(StatusCode.ERROR, "value private-value is invalid")
            }

        val event = span.events.single()
        assertEquals("exception", event.name)
        assertEquals(
            mapOf("exception.type" to IllegalArgumentException::class.java.name),
            event.attributes.asMap().mapKeys { it.key.key },
        )
        assertEquals(StatusCode.ERROR, span.status.statusCode)
        assertEquals("", span.status.description)
        assertFalse(span.toString().contains("private-value"))
    }

    @Test
    fun `exporter beans are wrapped once`() {
        val processor = RedactingExporterPostProcessor()
        val wrapped = processor.postProcessAfterInitialization(Capture(), "otlp")
        assertTrue(wrapped is RedactingSpanExporter)
        assertSame(wrapped, processor.postProcessAfterInitialization(wrapped, "otlp"))
    }

    private class Capture : SpanExporter {
        val spans = mutableListOf<SpanData>()

        override fun export(spans: Collection<SpanData>): CompletableResultCode {
            this.spans += spans
            return CompletableResultCode.ofSuccess()
        }

        override fun flush(): CompletableResultCode = CompletableResultCode.ofSuccess()

        override fun shutdown(): CompletableResultCode = CompletableResultCode.ofSuccess()
    }

    private fun exported(fill: (Span) -> Unit): SpanData {
        val capture = Capture()
        val provider =
            SdkTracerProvider
                .builder()
                .addSpanProcessor(SimpleSpanProcessor.create(RedactingSpanExporter(capture)))
                .build()
        val span = provider.get("test").spanBuilder("http get").startSpan()
        fill(span)
        span.end()
        provider.close()
        return capture.spans.single()
    }
}
