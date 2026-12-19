package bg.taxfiller.web.errors

import java.util.concurrent.ArrayBlockingQueue
import java.util.concurrent.ExecutorService
import java.util.concurrent.RejectedExecutionException
import java.util.concurrent.ThreadPoolExecutor
import java.util.concurrent.TimeUnit
import java.util.function.LongSupplier

/** At most [maxPerMinute] reports per fixed one-minute window of this process; an error loop must not flood GlitchTip. */
class ReportRateLimit(
    private val maxPerMinute: Int,
    private val nowMillis: LongSupplier = LongSupplier { System.currentTimeMillis() },
) {
    private var windowStart = Long.MIN_VALUE
    private var taken = 0

    @Synchronized
    fun tryAcquire(): Boolean {
        val now = nowMillis.asLong
        if (windowStart == Long.MIN_VALUE || now - windowStart >= WINDOW_MILLIS) {
            windowStart = now
            taken = 0
        }
        taken += 1
        return taken <= maxPerMinute
    }

    private companion object {
        const val WINDOW_MILLIS = 60_000L
    }
}

/** What a [ScrubbingErrorReporter] works with, so its constructor stays short. */
data class ReporterParts(
    val factory: ErrorEventFactory,
    val scrubber: ErrorScrubber,
    val sender: ErrorEventSender,
    val drops: DropListener,
)

/**
 * OP01c: flag check, rate cap (on the caller's thread, cheap and local), then on one background thread: event, scrub
 * (drop on failure), send (drop on failure). The queue is bounded; a full queue drops the report. [report] never throws
 * and never waits for the network.
 */
class ScrubbingErrorReporter(
    private val parts: ReporterParts,
    private val switch: ErrorReportingSwitch,
    private val rate: ReportRateLimit,
    private val executor: ExecutorService,
) : ErrorReporter,
    AutoCloseable {
    override fun report(
        error: Throwable,
        context: ErrorContext,
    ) {
        runCatching { submit(error, context) }.onFailure { drop("error") }
    }

    private fun submit(
        error: Throwable,
        context: ErrorContext,
    ) {
        if (!switch.enabled()) return
        if (!rate.tryAcquire()) return drop("rate")
        try {
            executor.execute { deliver(error, context) }
        } catch (_: RejectedExecutionException) {
            drop("queue")
        }
    }

    private fun deliver(
        error: Throwable,
        context: ErrorContext,
    ) {
        val body = runCatching { parts.scrubber.event(parts.factory.build(error, context)) }.getOrNull()
        if (body == null) return drop("scrub")
        if (!runCatching { parts.sender.send(body) }.getOrDefault(false)) drop("send")
    }

    private fun drop(reason: String) {
        // a broken listener must not escape either
        runCatching { parts.drops.dropped(reason) }
    }

    override fun close() {
        executor.shutdownNow()
    }

    companion object {
        const val QUEUE_SIZE = 50

        /** One daemon thread and a bounded queue; a full queue rejects (the report is dropped, the caller goes on). */
        fun boundedExecutor(queueSize: Int = QUEUE_SIZE): ExecutorService =
            ThreadPoolExecutor(
                1,
                1,
                0L,
                TimeUnit.MILLISECONDS,
                ArrayBlockingQueue(queueSize),
                { task -> Thread(task, "error-reporter").also { it.isDaemon = true } },
                ThreadPoolExecutor.AbortPolicy(),
            )
    }
}
