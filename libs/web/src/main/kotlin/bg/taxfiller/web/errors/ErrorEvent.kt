package bg.taxfiller.web.errors

import com.fasterxml.jackson.annotation.JsonInclude
import com.fasterxml.jackson.annotation.JsonProperty

/**
 * OP01c: the error report a service may send to GlitchTip (Sentry's `store` event format, a deliberately small subset;
 * the same fields as the BFF's, apps/bff/src/models/errorEvent.ts).
 *
 * Only these fields ever leave the process. There is no `request`, `user`, `contexts`, `breadcrumbs`, `modules`,
 * `threads` or `server_name`, no local variables and no source lines: an event is built field by field
 * ([ErrorEventFactory]), never copied from the error or the request.
 */
data class ErrorEvent(
    @get:JsonProperty("event_id") val eventId: String,
    /** Seconds since the epoch. */
    val timestamp: Double,
    val platform: String,
    val level: String,
    val logger: String,
    val environment: String,
    val release: String,
    /** `service`, `kind`, and for a request `route` (the template), `method`, `request_id`. */
    val tags: Map<String, String>,
    val exception: ExceptionValues,
    /** Scalar values only (string, number, boolean). */
    val extra: Map<String, Any>,
    val sdk: Sdk,
)

data class ExceptionValues(
    /** The cause chain, root cause first and the thrown exception last (Sentry's order). */
    val values: List<ErrorException>,
)

@JsonInclude(JsonInclude.Include.NON_NULL)
data class ErrorException(
    /** The exception's class name (`java.lang.IllegalStateException`). */
    val type: String,
    /** The message after scrubbing. */
    val value: String,
    val stacktrace: Stacktrace? = null,
)

data class Stacktrace(
    /** Oldest call first (Sentry's order). */
    val frames: List<ErrorFrame>,
)

/** One stack frame: class, method, file name (never a path) and line. No source line, no local variables. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class ErrorFrame(
    val module: String,
    val function: String,
    val filename: String?,
    val lineno: Int?,
    @get:JsonProperty("in_app") val inApp: Boolean,
)

data class Sdk(
    val name: String,
    val version: String,
)

/** Where an error was seen: a request the shared problem handler turned into a 500, or a scheduled job. */
enum class ErrorKind(
    val tag: String,
    val level: String,
) {
    REQUEST("request", "error"),
    JOB("job", "error"),

    /** A NATS delivery whose handler threw, or an outbox publish that failed (libs/messaging). */
    CONSUMER("consumer", "error"),
}

/** What the reporter may know about the place of an error. Never the URL, a header, the body or the caller. */
data class ErrorContext(
    val kind: ErrorKind,
    /** The route template (`/v1/cases/{id}`), never the raw URL. */
    val route: String? = null,
    val method: String? = null,
    val requestId: String? = null,
    /** Extra facts; only scalars are kept, scrubbed like the message. */
    val extra: Map<String, Any?> = emptyMap(),
)
