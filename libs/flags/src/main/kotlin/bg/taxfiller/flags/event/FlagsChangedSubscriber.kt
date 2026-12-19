package bg.taxfiller.flags.event

import bg.taxfiller.messaging.Bus
import bg.taxfiller.messaging.FlagsContract
import io.nats.client.Connection
import org.slf4j.LoggerFactory

/**
 * Listens for `flags.changed` on NATS and calls [onChange]. Every reader instance needs every event,
 * so this is a plain subscription, not a shared durable consumer. Connects in the background and
 * keeps trying; until it does, the periodic refresh covers.
 */
class FlagsChangedSubscriber(
    private val natsUrl: String,
    private val clientName: String,
    private val onChange: () -> Unit,
) : AutoCloseable {
    private val log = LoggerFactory.getLogger(FlagsChangedSubscriber::class.java)

    @Volatile private var closed = false
    private var connection: Connection? = null
    private var starter: Thread? = null

    @Synchronized
    fun start(): FlagsChangedSubscriber {
        starter =
            Thread(::connectUntilSubscribed, "flags-changed-subscribe").also {
                it.isDaemon = true
                it.start()
            }
        return this
    }

    @Suppress("TooGenericExceptionCaught") // the connect loop must survive any failure and retry
    private fun connectUntilSubscribed() {
        while (!closed) {
            try {
                subscribe()
                return
            } catch (_: InterruptedException) {
                return
            } catch (e: Exception) {
                log.warn("cannot subscribe to {} yet: {}", FlagsContract.CHANGED, e.javaClass.simpleName)
                Thread.sleep(RETRY_MILLIS)
            }
        }
    }

    @Synchronized
    private fun subscribe() {
        if (closed) return
        val nc = Bus.connect(natsUrl, clientName)
        nc.createDispatcher { onChange() }.subscribe(FlagsContract.CHANGED)
        connection = nc
    }

    @Synchronized
    override fun close() {
        closed = true
        starter?.interrupt()
        connection?.close()
        connection = null
    }

    private companion object {
        const val RETRY_MILLIS = 5_000L
    }
}
