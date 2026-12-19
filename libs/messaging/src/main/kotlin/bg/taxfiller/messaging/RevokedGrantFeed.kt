package bg.taxfiller.messaging

import io.nats.client.Connection
import io.nats.client.Message
import io.nats.client.PushSubscribeOptions
import io.nats.client.api.ConsumerConfiguration
import io.nats.client.api.DeliverPolicy
import org.slf4j.LoggerFactory
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneOffset

/** Where [RevokedGrantFeed] reads and how far back it replays on start. */
data class RevokedGrantFeedSettings(
    val stream: StreamSpec = GrantEvents.streamSpec,
    val subject: String = GrantEvents.REVOKED,
    /** Replayed on start: longer than a delegated token lives (5 minutes), so a restart forgets nothing that matters. */
    val replay: Duration = Duration.ofMinutes(10),
    val retryWait: Duration = Duration.ofSeconds(5),
)

/**
 * Fills a [RevokedGrantCache] from `identity.grant.revoked.v1` (PV11). One ephemeral ordered consumer per instance (no
 * durable: every instance needs every revocation), starting at the moment of [start] minus [RevokedGrantFeedSettings.replay]
 * (not the moment the connection succeeds: a slow or retried connect must not make a revocation published meanwhile fall
 * outside the window). Connects in the background and retries, so the service starts without NATS; until then it knows
 * only what it already knew.
 * Never logs a payload.
 */
class RevokedGrantFeed(
    private val url: String,
    private val clientName: String,
    private val cache: RevokedGrantCache,
    private val clock: Clock,
    private val settings: RevokedGrantFeedSettings = RevokedGrantFeedSettings(),
) : AutoCloseable {
    private val log = LoggerFactory.getLogger(RevokedGrantFeed::class.java)

    @Volatile var running = false
        private set

    /** True once the subscription exists (tests wait for it). */
    @Volatile var subscribed = false
        private set
    private var connection: Connection? = null
    private var starter: Thread? = null

    /** When [start] was called: the replay window counts back from here, not from when the connection succeeds. */
    private var startedAt: Instant = Instant.EPOCH

    @Synchronized
    fun start(): RevokedGrantFeed {
        if (running) return this
        running = true
        startedAt = clock.instant()
        starter =
            Thread(::connectAndSubscribe, "revoked-grants-$clientName").also {
                it.isDaemon = true
                it.start()
            }
        return this
    }

    @Suppress("TooGenericExceptionCaught") // the subscribe loop must survive any failure and retry
    private fun connectAndSubscribe() {
        while (running) {
            try {
                subscribe()
                return
            } catch (_: InterruptedException) {
                return
            } catch (e: Exception) {
                log.warn("cannot follow revoked grants yet: {}", e.javaClass.simpleName)
                if (!pause()) return
            }
        }
    }

    private fun subscribe() {
        val nc = Bus.connect(url, clientName)
        Bus.ensureStream(nc, settings.stream.name, settings.stream.subjects, settings.stream.maxAge)
        synchronized(this) {
            if (!running) {
                nc.close()
                return
            }
            connection = nc
            nc.jetStream().subscribe(settings.subject, nc.createDispatcher(), ::onMessage, false, options())
            subscribed = true
        }
        log.info("following revoked grants, replayed {}", settings.replay)
    }

    private fun options(): PushSubscribeOptions =
        PushSubscribeOptions
            .builder()
            .stream(settings.stream.name)
            .ordered(true)
            .configuration(
                ConsumerConfiguration
                    .builder()
                    .deliverPolicy(DeliverPolicy.ByStartTime)
                    .startTime(startedAt.minus(settings.replay).atZone(ZoneOffset.UTC))
                    .build(),
            ).build()

    private fun onMessage(msg: Message) {
        if (!cache.recordEvent(msg.data)) log.warn("dropped a malformed grant revocation")
    }

    private fun pause(): Boolean =
        try {
            Thread.sleep(settings.retryWait.toMillis())
            true
        } catch (_: InterruptedException) {
            false
        }

    @Synchronized
    override fun close() {
        running = false
        subscribed = false
        starter?.interrupt()
        connection?.close()
        connection = null
    }
}
