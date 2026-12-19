package bg.taxfiller.web.errors

import java.security.SecureRandom
import java.time.Clock
import java.util.Collections
import java.util.IdentityHashMap

/** The fixed fields of every event of this process. */
data class ReporterSettings(
    /** `spring.application.name`: the `service` tag and the logger. */
    val service: String,
    val environment: String,
    /** The git commit of the build (`TAXFILLER_COMMIT`). */
    val release: String,
)

/**
 * Builds the event field by field from the error and its context; nothing else of the error is read (no
 * `toString()`, no suppressed exceptions, no fields of custom exception classes). Not scrubbed yet: [ErrorScrubber].
 */
class ErrorEventFactory(
    private val settings: ReporterSettings,
    private val clock: Clock,
) {
    private val random = SecureRandom()

    fun build(
        error: Throwable,
        context: ErrorContext,
    ): ErrorEvent =
        ErrorEvent(
            eventId = eventId(),
            timestamp = clock.millis() / MILLIS_PER_SECOND,
            platform = "java",
            level = context.kind.level,
            logger = settings.service,
            environment = settings.environment,
            release = settings.release,
            tags = tags(context),
            exception = ExceptionValues(chain(error).map { exception(it) }),
            extra = context.extra.filterValues { it != null }.mapValues { (_, v) -> v as Any },
            sdk = Sdk(SDK_NAME, SDK_VERSION),
        )

    private fun tags(context: ErrorContext): Map<String, String> {
        val tags = linkedMapOf("service" to settings.service, "kind" to context.kind.tag)
        context.route?.let { tags["route"] = it }
        context.method?.let { tags["method"] = it }
        context.requestId?.let { tags["request_id"] = it }
        return tags
    }

    private fun exception(error: Throwable): ErrorException {
        val frames = frames(error.stackTrace)
        return ErrorException(
            type = error.javaClass.name,
            value = error.message.orEmpty(),
            stacktrace = if (frames.isEmpty()) null else Stacktrace(frames),
        )
    }

    private fun eventId(): String {
        val bytes = ByteArray(EVENT_ID_BYTES)
        random.nextBytes(bytes)
        return bytes.joinToString("") { "%02x".format(it) }
    }

    companion object {
        const val SDK_NAME = "taxfiller.kotlin"
        const val SDK_VERSION = "1"
        const val MAX_FRAMES = 30
        const val MAX_CHAIN = 5
        private const val EVENT_ID_BYTES = 16
        private const val MILLIS_PER_SECOND = 1000.0
        private val SAFE_NAME = Regex("^[A-Za-z0-9_$.<>\\[\\]-]{1,200}$")
        private val SAFE_FILE = Regex("^[A-Za-z0-9_$.-]{1,100}$")

        /** The error and its causes, root cause first (Sentry's order); at most five, cycles cut. */
        fun chain(error: Throwable): List<Throwable> {
            val seen = Collections.newSetFromMap(IdentityHashMap<Throwable, Boolean>())
            return generateSequence(error) { it.cause }
                .takeWhile { seen.add(it) }
                .take(MAX_CHAIN)
                .toList()
                .reversed()
        }

        /** The innermost 30 frames, oldest first; names that are not plain identifiers become `?`. */
        fun frames(trace: Array<StackTraceElement>): List<ErrorFrame> =
            trace
                .take(MAX_FRAMES)
                .map {
                    ErrorFrame(
                        module = safe(it.className),
                        function = safe(it.methodName),
                        filename = it.fileName?.takeIf { name -> SAFE_FILE.matches(name) },
                        lineno = it.lineNumber.takeIf { line -> line > 0 },
                        inApp = it.className.startsWith("bg.taxfiller."),
                    )
                }.reversed()

        private fun safe(name: String): String = if (SAFE_NAME.matches(name)) name else "?"
    }
}
