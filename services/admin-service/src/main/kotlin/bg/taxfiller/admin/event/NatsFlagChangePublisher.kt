package bg.taxfiller.admin.event

import bg.taxfiller.admin.service.FlagChangePublisher
import bg.taxfiller.messaging.CommandPublisher
import bg.taxfiller.messaging.FlagsChanged
import bg.taxfiller.messaging.FlagsContract
import com.fasterxml.jackson.databind.ObjectMapper
import org.slf4j.LoggerFactory
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors

/**
 * Publishes `flags.changed` on the FLAGS stream, off the request thread so a NATS outage costs the admin
 * nothing. Readers also poll every 30 s, so a lost event only delays a change.
 */
class NatsFlagChangePublisher(
    private val bus: CommandPublisher,
    private val json: ObjectMapper,
    private val executor: ExecutorService =
        Executors.newSingleThreadExecutor { task -> Thread(task, "flags-publish").also { it.isDaemon = true } },
) : FlagChangePublisher,
    AutoCloseable {
    private val log = LoggerFactory.getLogger(NatsFlagChangePublisher::class.java)

    @Suppress("TooGenericExceptionCaught") // a failed publish must never fail the flag change: it is logged and dropped
    override fun publish(event: FlagsChanged) {
        executor.execute {
            try {
                bus.publish(FlagsContract.CHANGED, "flags-${event.environment}-${event.revision}", json.writeValueAsBytes(event))
            } catch (e: Exception) {
                log.warn("flags.changed not published for revision {}: {}", event.revision, e.javaClass.simpleName)
            }
        }
    }

    override fun close() {
        executor.shutdown()
    }
}

/** Used when NATS is switched off (tests, a single-process run): changes are still stored and served. */
class NoopFlagChangePublisher : FlagChangePublisher {
    override fun publish(event: FlagsChanged) = Unit
}
