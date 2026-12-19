package bg.taxfiller.admin.event

import bg.taxfiller.admin.mapper.UsageEventMapper
import bg.taxfiller.admin.service.UsageEventHandler
import bg.taxfiller.messaging.Bus
import bg.taxfiller.messaging.CaseEvents
import bg.taxfiller.messaging.ConsumerSettings
import bg.taxfiller.messaging.DurableConsumer
import bg.taxfiller.messaging.IdentityEvents
import bg.taxfiller.messaging.NotifyContract
import bg.taxfiller.messaging.NotifyEvents
import io.nats.client.Connection
import org.slf4j.LoggerFactory
import org.springframework.context.SmartLifecycle
import java.time.Duration
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledExecutorService
import java.util.concurrent.TimeUnit

/** One durable pull consumer: which stream and subject, under which name. */
data class UsageSubscription(
    val stream: String,
    val durable: String,
    val subject: String,
)

/** The usage subjects of contracts/events/usage.md, one durable consumer each (names start with `admin-service-usage`). */
object UsageSubscriptions {
    private const val PREFIX = "admin-service-usage"

    val all =
        listOf(
            UsageSubscription(IdentityEvents.STREAM, "$PREFIX-user-registered", IdentityEvents.REGISTERED),
            UsageSubscription(IdentityEvents.STREAM, "$PREFIX-user-verified", IdentityEvents.VERIFIED),
            UsageSubscription(CaseEvents.STREAM, "$PREFIX-case", "case.>"),
            UsageSubscription(UsageEventMapper.DOCUMENT_STREAM, "$PREFIX-document-extracted", UsageEventMapper.DOCUMENT_EXTRACTED),
            UsageSubscription(UsageEventMapper.DOCUMENT_STREAM, "$PREFIX-document-failed", UsageEventMapper.DOCUMENT_FAILED),
            UsageSubscription(NotifyContract.STREAM, "$PREFIX-notify-sent", NotifyEvents.SENT),
            UsageSubscription(NotifyContract.STREAM, "$PREFIX-notify-failed", NotifyEvents.FAILED),
        )
}

/**
 * Starts the usage consumers when the application is up (retrying until NATS answers), makes sure the streams
 * exist, and runs the hourly cleanup of processed event ids. A message is acknowledged only after its count is
 * stored; a duplicate is recognised by the event id in the database, not by the consumer.
 */
class UsageConsumerLifecycle(
    private val natsUrl: String,
    private val consumersEnabled: Boolean,
    private val handler: UsageEventHandler,
    private val purge: () -> Int,
) : SmartLifecycle {
    private val log = LoggerFactory.getLogger(UsageConsumerLifecycle::class.java)

    @Volatile private var running = false
    private var connection: Connection? = null
    private val consumers = mutableListOf<DurableConsumer>()
    private var starter: Thread? = null
    private var cleaner: ScheduledExecutorService? = null

    override fun isRunning(): Boolean = running

    @Synchronized
    override fun start() {
        if (running) return
        running = true
        cleaner =
            Executors.newSingleThreadScheduledExecutor { Thread(it, "usage-cleanup").also { t -> t.isDaemon = true } }.also {
                it.scheduleWithFixedDelay(::cleanup, CLEANUP_DELAY.toMinutes(), CLEANUP_PERIOD.toMinutes(), TimeUnit.MINUTES)
            }
        if (!consumersEnabled) return
        starter =
            Thread(::connectAndConsume, "usage-consumer-start").also {
                it.isDaemon = true
                it.start()
            }
    }

    @Suppress("TooGenericExceptionCaught") // a scheduled task that throws is cancelled for good: log and carry on
    private fun cleanup() {
        try {
            val removed = purge()
            if (removed > 0) log.info("removed {} processed event ids", removed)
        } catch (e: Exception) {
            log.warn("cleanup of processed events failed: {}", e.javaClass.simpleName)
        }
    }

    @Suppress("TooGenericExceptionCaught") // the start loop must survive any failure and retry
    private fun connectAndConsume() {
        while (running) {
            try {
                bind()
                log.info("usage consumers started")
                return
            } catch (_: InterruptedException) {
                return
            } catch (e: Exception) {
                log.warn("cannot start the usage consumers yet: {}", e.javaClass.simpleName)
                if (!pause()) return
            }
        }
    }

    private fun bind() {
        val nc = Bus.connect(natsUrl, "admin-service-usage")
        ensureStreams(nc)
        synchronized(this) {
            if (!running) {
                nc.close()
                return
            }
            connection = nc
            UsageSubscriptions.all.forEach { consumers += consumer(nc, it) }
        }
    }

    private fun ensureStreams(nc: Connection) {
        listOf(IdentityEvents.streamSpec, CaseEvents.streamSpec, NotifyContract.streamSpec).forEach {
            Bus.ensureStream(nc, it.name, it.subjects, it.maxAge)
        }
        Bus.ensureStream(nc, UsageEventMapper.DOCUMENT_STREAM, listOf("document.>"))
    }

    private fun consumer(
        nc: Connection,
        sub: UsageSubscription,
    ): DurableConsumer =
        DurableConsumer(nc, ConsumerSettings(sub.stream, sub.durable, sub.subject)) {
            handler.handle(it.subject, it.messageId, it.data)
        }.start()

    private fun pause(): Boolean =
        try {
            Thread.sleep(RETRY_MILLIS)
            true
        } catch (_: InterruptedException) {
            false
        }

    @Synchronized
    override fun stop() {
        running = false
        starter?.interrupt()
        cleaner?.shutdownNow()
        consumers.forEach { it.close() }
        consumers.clear()
        connection?.close()
        connection = null
    }

    private companion object {
        const val RETRY_MILLIS = 5_000L
        val CLEANUP_DELAY: Duration = Duration.ofMinutes(1)
        val CLEANUP_PERIOD: Duration = Duration.ofHours(1)
    }
}
