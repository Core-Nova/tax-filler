package bg.taxfiller.notification.event

import bg.taxfiller.messaging.Bus
import bg.taxfiller.messaging.ConsumerSettings
import bg.taxfiller.messaging.DurableConsumer
import bg.taxfiller.messaging.NotifyContract
import bg.taxfiller.notification.config.NotificationProperties
import io.nats.client.Connection
import org.slf4j.LoggerFactory
import org.springframework.context.SmartLifecycle

/**
 * Starts the durable consumer on the NOTIFY stream when the application is up, retrying until NATS
 * answers, and closes it on shutdown. Messages are acknowledged only after the email is handled.
 */
class EmailConsumerLifecycle(
    private val props: NotificationProperties.Nats,
    private val listener: EmailRequestedListener,
) : SmartLifecycle {
    private val log = LoggerFactory.getLogger(EmailConsumerLifecycle::class.java)

    @Volatile private var running = false
    private var connection: Connection? = null
    private var consumer: DurableConsumer? = null
    private var starter: Thread? = null

    override fun isRunning(): Boolean = running

    @Synchronized
    override fun start() {
        if (running || !props.enabled) return
        running = true
        starter =
            Thread(::connectAndConsume, "notify-consumer-start").also {
                it.isDaemon = true
                it.start()
            }
    }

    private fun connectAndConsume() {
        while (running) {
            try {
                bind()
                log.info("email command consumer started")
                return
            } catch (_: InterruptedException) {
                return
            } catch (e: Exception) {
                log.warn("cannot start the email command consumer yet: {}", e.javaClass.simpleName)
                if (!pause()) return
            }
        }
    }

    private fun bind() {
        val nc = Bus.connect(props.url, "notification-service")
        Bus.ensureStream(nc, props.stream, props.streamSubjects, NotifyContract.RETENTION)
        synchronized(this) {
            if (!running) {
                nc.close()
                return
            }
            connection = nc
            consumer =
                DurableConsumer(
                    nc,
                    ConsumerSettings(props.stream, props.durable, props.subject, maxDeliveries = MAX_DELIVERIES),
                    onGiveUp = listener::onGiveUp,
                    handler = listener::onEvent,
                ).start()
        }
    }

    /** False when interrupted, which means shutting down. */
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
        consumer?.close()
        consumer = null
        connection?.close()
        connection = null
    }

    private companion object {
        const val RETRY_MILLIS = 5_000L

        /** Nearly four hours of retries: a provider outage is ridden out, an older message is no longer worth sending. */
        const val MAX_DELIVERIES = 10
    }
}
