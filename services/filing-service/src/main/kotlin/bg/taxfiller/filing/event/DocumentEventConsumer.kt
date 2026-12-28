package bg.taxfiller.filing.event

import bg.taxfiller.filing.config.FilingProperties
import bg.taxfiller.filing.service.ProposalIntake
import bg.taxfiller.messaging.Bus
import bg.taxfiller.messaging.ConsumerSettings
import bg.taxfiller.messaging.DurableConsumer
import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.JdbcIdempotencyStore
import com.fasterxml.jackson.databind.ObjectMapper
import io.nats.client.Connection
import org.slf4j.LoggerFactory
import org.springframework.context.SmartLifecycle
import org.springframework.stereotype.Component
import javax.sql.DataSource

/**
 * Runs the two durable consumers while the application is up. Connecting happens in the background
 * and is retried, so the service starts and answers requests even when NATS is not there yet.
 */
@Component
class DocumentEventConsumer(
    private val props: FilingProperties,
    private val intake: ProposalIntake,
    private val dataSource: DataSource,
    private val json: ObjectMapper,
) : SmartLifecycle {
    private val log = LoggerFactory.getLogger(DocumentEventConsumer::class.java)

    @Volatile private var running = false
    private var connection: Connection? = null
    private val consumers = mutableListOf<DurableConsumer>()
    private var starter: Thread? = null

    override fun isRunning(): Boolean = running

    @Synchronized
    override fun start() {
        if (running || !props.consumerEnabled) return
        running = true
        starter =
            Thread(::connectAndConsume, "document-consumer-start").also {
                it.isDaemon = true
                it.start()
            }
    }

    private fun connectAndConsume() {
        while (running) {
            try {
                val nc = Bus.connect(props.natsUrl, "filing-service")
                Bus.ensureStream(nc, STREAM, listOf("document.>"))
                val store = JdbcIdempotencyStore(dataSource)
                synchronized(this) {
                    if (!running) {
                        nc.close()
                        return
                    }
                    connection = nc
                    listOf(ProposalIntake.SUBJECT_EXTRACTED, ProposalIntake.SUBJECT_FAILED).forEach { subject ->
                        consumers +=
                            DurableConsumer(
                                nc,
                                ConsumerSettings(STREAM, "${props.consumerPrefix}-" + subject.replace('.', '-'), subject),
                                store,
                                idOf = ::idOf,
                            ) { intake.handle(it.subject, it.data, it.storedAt) }.start()
                    }
                }
                log.info("document event consumers started")
                return
            } catch (e: InterruptedException) {
                return
            } catch (e: Exception) {
                log.warn("cannot start document consumers yet: {}", e.javaClass.simpleName)
                try {
                    Thread.sleep(5_000)
                } catch (_: InterruptedException) {
                    return
                }
            }
        }
    }

    /** Subject, document and template set version: a rescan with new templates is a new event. */
    private fun idOf(event: Event): String? =
        runCatching {
            val body = json.readTree(event.data)
            "${event.subject}:${body["documentId"].asText()}:${body["templateSetVersion"]?.asText().orEmpty()}"
        }.getOrNull()

    @Synchronized
    override fun stop() {
        running = false
        starter?.interrupt()
        consumers.forEach { it.close() }
        consumers.clear()
        connection?.close()
        connection = null
    }

    private companion object {
        const val STREAM = "DOCUMENT"
    }
}
