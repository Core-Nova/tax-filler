package bg.taxfiller.web.tracing

import io.opentelemetry.api.common.AttributeKey
import io.opentelemetry.api.common.Attributes
import io.opentelemetry.api.common.AttributesBuilder
import io.opentelemetry.api.trace.StatusCode
import io.opentelemetry.sdk.common.CompletableResultCode
import io.opentelemetry.sdk.trace.data.DelegatingSpanData
import io.opentelemetry.sdk.trace.data.EventData
import io.opentelemetry.sdk.trace.data.SpanData
import io.opentelemetry.sdk.trace.data.StatusData
import io.opentelemetry.sdk.trace.export.SpanExporter

/**
 * C20: what a span may carry when it leaves the service. Spans hold technical facts only (method, route template,
 * status, service, timing): never a URL query string, header, cookie, body, principal or caller address, nor an
 * exception message, because those can hold personal or tax data (CLAUDE.md, "Non-negotiables").
 *
 * - URL attributes (`http.url`, `url.full`, ...) keep scheme, host and path; the query string and fragment are cut.
 * - Attributes whose key names a header, cookie, body, query, principal, user or client address are dropped.
 * - An `exception` event keeps `exception.type` only (no message, no stack trace); an error status loses its
 *   description (Micrometer puts the exception message there).
 *
 * Wraps every exporter bean ([TracingAutoConfiguration]), so the rule holds whatever instrumentation adds a span.
 */
class RedactingSpanExporter(
    private val delegate: SpanExporter,
) : SpanExporter {
    override fun export(spans: Collection<SpanData>): CompletableResultCode = delegate.export(spans.map(::redact))

    override fun flush(): CompletableResultCode = delegate.flush()

    override fun shutdown(): CompletableResultCode = delegate.shutdown()

    /** A span as it may be exported. */
    private class RedactedSpan(
        span: SpanData,
    ) : DelegatingSpanData(span) {
        private val attributes = cleanAttributes(span.attributes)
        private val events = span.events.map(::cleanEvent)
        private val status = if (span.status.statusCode == StatusCode.ERROR) StatusData.error() else span.status

        override fun getAttributes(): Attributes = attributes

        override fun getEvents(): List<EventData> = events

        override fun getStatus(): StatusData = status

        override fun getTotalAttributeCount(): Int = attributes.size()
    }

    companion object {
        private val URL_KEYS = setOf("http.url", "url.full", "http.target", "uri", "url.original")
        private val PRIVATE_KEY_PARTS =
            listOf("header", "cookie", "body", "query", "principal", "user", "client.address", "remote", "peer.ip")
        private val EXCEPTION_TYPE: AttributeKey<String> = AttributeKey.stringKey("exception.type")

        fun redact(span: SpanData): SpanData = RedactedSpan(span)

        /** True when an attribute with this key may not leave the service. */
        fun isPrivate(key: String): Boolean = key.lowercase().let { k -> PRIVATE_KEY_PARTS.any { k.contains(it) } }

        /** The attributes that may be exported, URL values without their query string or fragment. */
        fun cleanAttributes(attributes: Attributes): Attributes {
            val builder = Attributes.builder()
            attributes.forEach { key, value ->
                if (!isPrivate(key.key)) {
                    val text = value.toString()
                    if (key.key in URL_KEYS) builder.put(key.key, withoutQuery(text)) else putAs(builder, key, value)
                }
            }
            return builder.build()
        }

        @Suppress("UNCHECKED_CAST")
        private fun putAs(
            builder: AttributesBuilder,
            key: AttributeKey<*>,
            value: Any,
        ) {
            builder.put(key as AttributeKey<Any>, value)
        }

        /** An exception event keeps its type; other events keep their name and the attributes that may be exported. */
        fun cleanEvent(event: EventData): EventData {
            if (event.name != "exception") {
                return EventData.create(event.epochNanos, event.name, cleanAttributes(event.attributes))
            }
            val type = event.attributes.get(EXCEPTION_TYPE)
            val kept = if (type == null) Attributes.empty() else Attributes.of(EXCEPTION_TYPE, type)
            return EventData.create(event.epochNanos, event.name, kept)
        }

        /** `https://host/v1/x?term=y#f` → `https://host/v1/x`. */
        fun withoutQuery(url: String): String {
            val cut = url.indexOfAny(charArrayOf('?', '#'))
            return if (cut < 0) url else url.substring(0, cut)
        }
    }
}
