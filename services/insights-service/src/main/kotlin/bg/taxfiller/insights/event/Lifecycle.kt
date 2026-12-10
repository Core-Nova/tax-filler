package bg.taxfiller.insights.event

import bg.taxfiller.insights.service.RebuildService
import bg.taxfiller.messaging.ConsumerRunner
import bg.taxfiller.messaging.OutboxRelay
import org.springframework.boot.ApplicationArguments
import org.springframework.boot.ApplicationRunner
import org.springframework.context.SmartLifecycle
import org.springframework.scheduling.annotation.Scheduled

/** Starts the durable consumers with the application and closes them on shutdown. */
class InsightsEventConsumers(
    private val runners: List<ConsumerRunner>,
) : SmartLifecycle {
    override fun start() {
        runners.forEach { it.start() }
    }

    override fun stop() {
        runners.forEach { it.close() }
    }

    override fun isRunning(): Boolean = runners.any { it.running }
}

/** Calls the relay on a timer. Only exists when `taxfiller.insights.outbox.relay-enabled` is true (the default). */
class OutboxScheduler(
    private val relay: OutboxRelay,
) {
    @Scheduled(fixedDelayString = "\${taxfiller.insights.outbox.interval-ms:2000}")
    fun tick() {
        relay.runOnce()
    }
}

/** The rebuild command: with `taxfiller.insights.rebuild-on-start=true` the streams are replayed once at start-up. */
class RebuildOnStart(
    private val rebuild: RebuildService,
) : ApplicationRunner {
    override fun run(args: ApplicationArguments) {
        rebuild.rebuild()
    }
}
