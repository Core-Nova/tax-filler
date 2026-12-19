package bg.taxfiller.messaging

import io.nats.client.Connection
import org.slf4j.LoggerFactory
import java.time.Duration

/**
 * Connects to NATS in the background, makes sure [stream] exists and runs one [DurableConsumer] until closed.
 * Connecting is retried, so a service starts (and answers requests) while NATS is not there yet. Services wrap
 * it in their framework's lifecycle (start with the application, close on shutdown).
 */
class ConsumerRunner(
    private val url: String,
    private val clientName: String,
    private val stream: StreamSpec,
    private val settings: ConsumerSettings,
    /** Brings older payloads up to the version [handler] knows (PV15). */
    private val upcasters: Upcasters,
    private val handler: (Event) -> Unit,
) : AutoCloseable {
    constructor(
        url: String,
        clientName: String,
        stream: StreamSpec,
        settings: ConsumerSettings,
        handler: (Event) -> Unit,
    ) : this(url, clientName, stream, settings, Upcasters.NONE, handler)

    private val log = LoggerFactory.getLogger(ConsumerRunner::class.java)

    @Volatile var running = false
        private set
    private var connection: Connection? = null
    private var consumer: DurableConsumer? = null
    private var starter: Thread? = null

    /** Wait between connection attempts. */
    var retryWait: Duration = Duration.ofSeconds(5)

    @Synchronized
    fun start(): ConsumerRunner {
        if (running) return this
        running = true
        starter =
            Thread(::connectAndConsume, "consumer-start-${settings.durable}").also {
                it.isDaemon = true
                it.start()
            }
        return this
    }

    @Suppress("TooGenericExceptionCaught") // the consumer loop must survive any failure and reconnect
    private fun connectAndConsume() {
        while (running) {
            try {
                bind()
                log.info("consumer {} started", settings.durable)
                return
            } catch (_: InterruptedException) {
                return
            } catch (e: Exception) {
                log.warn("cannot start consumer {} yet: {}", settings.durable, e.javaClass.simpleName)
                if (!pause()) return
            }
        }
    }

    private fun bind() {
        val nc = Bus.connect(url, clientName)
        Bus.ensureStream(nc, stream.name, stream.subjects, stream.maxAge)
        synchronized(this) {
            if (!running) {
                nc.close()
                return
            }
            connection = nc
            consumer = DurableConsumer(nc, settings, upcasters = upcasters, handler = handler).start()
        }
    }

    private fun pause(): Boolean =
        try {
            Thread.sleep(retryWait.toMillis())
            true
        } catch (_: InterruptedException) {
            false
        }

    @Synchronized
    override fun close() {
        running = false
        starter?.interrupt()
        consumer?.close()
        consumer = null
        connection?.close()
        connection = null
    }
}
