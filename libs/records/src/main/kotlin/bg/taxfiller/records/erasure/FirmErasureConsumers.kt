package bg.taxfiller.records.erasure

import bg.taxfiller.messaging.ConsumerRunner
import bg.taxfiller.messaging.ConsumerSettings
import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.FirmClientDeleted
import bg.taxfiller.messaging.FirmDeleted
import bg.taxfiller.messaging.FirmErasureEvents
import bg.taxfiller.messaging.FirmErasureRequested
import com.fasterxml.jackson.databind.ObjectMapper
import org.slf4j.LoggerFactory
import org.springframework.context.SmartLifecycle
import java.time.Duration
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledExecutorService
import java.util.concurrent.TimeUnit

/** Reads identity's three messages and hands them to the service. What cannot be read throws, and is delivered again. */
class FirmErasureListener(
    private val erasure: ScopeErasureService,
    private val json: ObjectMapper,
) {
    fun onEvent(event: Event) {
        when (event.subject) {
            FirmErasureEvents.REQUESTED -> {
                val asked = json.readValue(event.data, FirmErasureRequested::class.java)
                erasure.asked(ErasureScope(asked.requestId, asked.firmId, asked.clientId), asked.round)
            }
            FirmErasureEvents.FIRM_DELETED -> {
                val deleted = json.readValue(event.data, FirmDeleted::class.java)
                erasure.announced(ErasureScope(deleted.requestId, deleted.firmId, null), deleted.round, deleted.taxpayerIds)
            }
            FirmErasureEvents.CLIENT_DELETED -> {
                val deleted = json.readValue(event.data, FirmClientDeleted::class.java)
                erasure.announced(ErasureScope(deleted.requestId, deleted.firmId, deleted.clientId), deleted.round)
            }
            else -> error("no handler for ${event.subject}")
        }
    }
}

/**
 * The durable consumers of a service ([durables]: subject to durable name, as in asyncapi) and the job that deletes, on
 * while the application is up.
 */
class FirmErasureLifecycle(
    natsUrl: String,
    clientName: String,
    durables: Map<String, String>,
    listener: FirmErasureListener,
    private val erasure: ScopeErasureService,
    private val every: Duration = Duration.ofSeconds(15),
) : SmartLifecycle {
    private val log = LoggerFactory.getLogger(FirmErasureLifecycle::class.java)
    private val stream = FirmErasureEvents.streamSpec
    private val runners =
        durables.map { (subject, durable) ->
            ConsumerRunner(natsUrl, "$clientName-$durable", stream, ConsumerSettings(stream.name, durable, subject), listener::onEvent)
        }
    private var job: ScheduledExecutorService? = null

    override fun start() {
        if (job != null) return
        runners.forEach { it.start() }
        job =
            Executors.newSingleThreadScheduledExecutor { Thread(it, "firm-erasure").apply { isDaemon = true } }.also {
                it.scheduleWithFixedDelay(::pass, every.toMillis(), every.toMillis(), TimeUnit.MILLISECONDS)
            }
    }

    override fun stop() {
        job?.shutdownNow()
        job = null
        runners.forEach { it.close() }
    }

    override fun isRunning(): Boolean = job != null

    /** The database may be away: the next pass tries again, the schedule must not end with an exception. */
    @Suppress("TooGenericExceptionCaught")
    private fun pass() {
        try {
            erasure.runDue()
        } catch (e: Exception) {
            log.warn("deletion pass failed error={}", e.javaClass.simpleName)
        }
    }
}
