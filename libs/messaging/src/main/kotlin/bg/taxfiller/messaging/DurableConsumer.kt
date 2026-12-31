package bg.taxfiller.messaging

import bg.taxfiller.common.ErasedScope
import io.nats.client.Connection
import io.nats.client.Message
import io.nats.client.PullSubscribeOptions
import io.nats.client.api.AckPolicy
import io.nats.client.api.ConsumerConfiguration
import org.slf4j.LoggerFactory
import java.time.Duration

data class ConsumerSettings(
    val stream: String,
    val durable: String,
    val filterSubject: String,
    /**
     * Deliveries before the message is given up on ([DurableConsumer]'s `onGiveUp`, then terminated). Null, the default:
     * never. The message then comes back at the last [backoff] step until it is handled or its stream lets it expire.
     */
    val maxDeliveries: Int? = null,
    /** Wait before redelivery after a failed attempt: the n-th failure waits the n-th entry, the last repeats. */
    val backoff: List<Duration> = DEFAULT_BACKOFF,
    val ackWait: Duration = Duration.ofSeconds(30),
    val batchSize: Int = 10,
    val fetchWait: Duration = Duration.ofSeconds(1),
    /** While the service's database is away: the wait between tries of the same message, and how long that goes on. */
    val databaseWait: Duration = Duration.ofSeconds(5),
    val databaseHold: Duration = Duration.ofMinutes(15),
) {
    init {
        require(backoff.isNotEmpty()) { "a consumer needs at least one backoff step" }
    }

    /** True from the delivery on that waits the last backoff step: the message is parked, somebody has to look. */
    internal fun parkedAt(deliveries: Long): Boolean = deliveries >= backoff.size

    internal fun waitAfter(deliveries: Long): Duration = backoff[minOf(deliveries, backoff.size.toLong()).toInt() - 1]

    companion object {
        /** Seconds first (a short hiccup), then minutes; about 45 minutes after the first failure, once an hour. */
        val DEFAULT_BACKOFF: List<Duration> =
            listOf(
                Duration.ofSeconds(1),
                Duration.ofSeconds(5),
                Duration.ofSeconds(30),
                Duration.ofMinutes(2),
                Duration.ofMinutes(10),
                Duration.ofMinutes(30),
                Duration.ofHours(1),
            )
    }
}

/**
 * A durable pull consumer on one subject. A message is acknowledged only after [handler] returned.
 *
 * A handler that throws gets the message back after a growing wait; by default it is never given up on (a fixed release
 * picks it up by itself). A message at the last step counts as parked ([MessagingMetrics.deliveryParked], alert
 * `TaxfillerEventParked`). When the failure is the service's own database being away ([DatabaseAway]) the consumer
 * stops where it is and tries the same message again every few seconds, so an outage neither uses up tries nor changes
 * the order of events.
 *
 * An event about a firm or client group that was deleted (V48, [ErasedScope]) is acknowledged and dropped: the database
 * refused to write it, and it always will.
 *
 * With an [idempotency] store, a message whose id was already handled is acknowledged and skipped.
 * [upcasters] (PV15) bring an older payload up to the version the handler knows before it runs.
 */
class DurableConsumer(
    private val connection: Connection,
    private val settings: ConsumerSettings,
    private val idempotency: IdempotencyStore? = null,
    /** The idempotency key of a message; defaults to its `Nats-Msg-Id`. A null key means no idempotency check. */
    private val idOf: (Event) -> String? = { it.messageId },
    /** Told before a message is terminated (only with [ConsumerSettings.maxDeliveries]); when it throws, it is asked again. */
    private val onGiveUp: (Event, Throwable) -> Unit = { e, t ->
        LoggerFactory.getLogger(DurableConsumer::class.java).error(
            "gave up on message subject={} deliveries={} error={}",
            e.subject,
            e.deliveries,
            t.javaClass.simpleName,
        )
    },
    private val upcasters: Upcasters = Upcasters.NONE,
    private val handler: (Event) -> Unit,
) : AutoCloseable {
    private val log = LoggerFactory.getLogger(DurableConsumer::class.java)

    /** OP19: the consumer's backlog in the stream, sampled every 30 s on the fetch thread. */
    private val lag = ConsumerLagSampler(settings.stream, settings.durable)

    @Volatile private var running = false
    private var thread: Thread? = null

    @Synchronized
    fun start(): DurableConsumer {
        if (running) return this
        running = true
        thread =
            Thread(::loop, "nats-consumer-${settings.durable}").also {
                it.isDaemon = true
                it.start()
            }
        return this
    }

    @Synchronized
    override fun close() {
        running = false
        thread?.interrupt()
        thread?.join(5_000)
        thread = null
    }

    @Suppress("TooGenericExceptionCaught") // the fetch loop must survive any failure and retry
    private fun loop() {
        while (running) {
            try {
                consume()
            } catch (_: InterruptedException) {
                return
            } catch (e: Exception) {
                if (!running) return
                // typically: server away or stream not there yet; the client reconnects, we rebind
                log.warn("consumer {} will retry: {}", settings.durable, e.javaClass.simpleName)
                try {
                    Thread.sleep(2_000)
                } catch (_: InterruptedException) {
                    return
                }
            }
        }
    }

    private fun consume() {
        // create or update, then bind: a consumer left by an older release takes over the settings of this one
        connection.jetStreamManagement().addOrUpdateConsumer(settings.stream, configuration())
        val sub = connection.jetStream().subscribe(null, PullSubscribeOptions.bind(settings.stream, settings.durable))
        while (running) {
            val batch = sub.fetch(settings.batchSize, settings.fetchWait)
            batch.forEachIndexed { i, msg -> process(msg, batch.subList(i + 1, batch.size)) }
            lag.sample { sub.consumerInfo }
        }
    }

    /** The server never stops redelivering by itself: [process] alone decides when a message is given up on. */
    private fun configuration(): ConsumerConfiguration =
        ConsumerConfiguration
            .builder()
            .durable(settings.durable)
            .filterSubject(settings.filterSubject)
            .ackPolicy(AckPolicy.Explicit)
            .ackWait(settings.ackWait)
            .maxDeliver(UNLIMITED)
            .build()

    /** Handles one message; [waiting] are the ones fetched with it, kept alive while the database is away. */
    @Suppress("TooGenericExceptionCaught") // any handler failure, an Error too, means redelivery and never a dead thread
    internal fun process(
        msg: Message,
        waiting: List<Message> = emptyList(),
    ) {
        val meta = msg.metaData()
        val messageId = msg.headers?.getFirst("Nats-Msg-Id")
        val eventOf = { data: ByteArray -> Event(msg.subject, data, messageId, meta.deliveredCount(), meta.timestamp().toInstant()) }
        var event = eventOf(msg.data)
        try {
            whileDatabaseAway(listOf(msg) + waiting) {
                event = eventOf(upcasters.apply(msg.subject, msg.data))
                handleOnce(event)
            }
        } catch (e: InterruptedException) {
            throw e // closing: the message is neither handled nor failed, the server gives it to the next consumer
        } catch (t: Throwable) {
            if (!ErasedScope.causes(t)) {
                failed(msg, event, t)
                return
            }
            log.info("consumer {} dropped an event of a deleted firm or client subject={}", settings.durable, event.subject)
        }
        msg.ackSync(ACK_TIMEOUT)
    }

    private fun handleOnce(event: Event) {
        val store = idempotency
        val id = if (store != null) idOf(event) else null
        if (store == null || id == null) return handler(event)
        if (store.handled(id)) return
        handler(event)
        store.remember(id)
    }

    /** Runs [attempt] again every few seconds for as long as it fails because the database is away. */
    @Suppress("TooGenericExceptionCaught") // frameworks wrap the SQL error in exceptions of their own
    private fun whileDatabaseAway(
        held: List<Message>,
        attempt: () -> Unit,
    ) {
        val end = System.nanoTime() + settings.databaseHold.toNanos()
        while (true) {
            try {
                return attempt()
            } catch (e: Exception) {
                if (!DatabaseAway.causes(e) || System.nanoTime() >= end) throw e
                log.warn("consumer {} waits for the database: {}", settings.durable, e.javaClass.simpleName)
            }
            held.forEach { it.inProgress() }
            Thread.sleep(settings.databaseWait.toMillis())
        }
    }

    @Suppress("TooGenericExceptionCaught") // a give-up that fails must not lose the message either
    private fun failed(
        msg: Message,
        event: Event,
        error: Throwable,
    ) {
        val failure = DeliveryFailure(DeliveryFailure.CONSUMER, settings.durable, event.subject, event.deliveries)
        DeliveryFailures.failed(error, failure)
        val last = settings.maxDeliveries
        if (last != null && event.deliveries >= last) {
            try {
                onGiveUp(event, error)
                MessagingMeters.deliveryGivenUp(settings.stream, settings.durable)
                msg.term()
                return
            } catch (e: Exception) {
                log.error("consumer {} could not give up on a message: {}", settings.durable, e.javaClass.simpleName)
            }
        }
        if (settings.parkedAt(event.deliveries)) {
            MessagingMeters.deliveryParked(settings.stream, settings.durable)
            log.error(
                "message parked consumer={} subject={} deliveries={} error={}",
                settings.durable,
                event.subject,
                event.deliveries,
                error.javaClass.simpleName,
            )
        }
        msg.nakWithDelay(settings.waitAfter(event.deliveries))
    }

    private companion object {
        val ACK_TIMEOUT: Duration = Duration.ofSeconds(5)
        const val UNLIMITED = -1L
    }
}
