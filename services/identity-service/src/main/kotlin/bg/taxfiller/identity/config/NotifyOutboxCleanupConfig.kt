package bg.taxfiller.identity.config

import bg.taxfiller.identity.repository.JdbcNotifyOutboxRepository
import bg.taxfiller.identity.repository.NotifyOutboxRepository
import bg.taxfiller.identity.service.NotifyOutboxCleanupService
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.scheduling.annotation.EnableScheduling
import org.springframework.scheduling.annotation.Scheduled
import java.time.Clock
import java.time.Duration

/** Wiring of the link retention of the e-mail commands in the identity outbox (OP21). */
@Configuration
class NotifyOutboxCleanupConfig {
    @Bean
    fun notifyOutboxRepository(jdbc: JdbcClient): NotifyOutboxRepository = JdbcNotifyOutboxRepository(jdbc)

    @Bean
    fun notifyOutboxCleanupService(
        rows: NotifyOutboxRepository,
        clock: Clock,
        props: IdentityOutboxProperties,
    ): NotifyOutboxCleanupService = NotifyOutboxCleanupService(rows, clock, Duration.ofSeconds(props.notifyPayloadKeepSeconds))
}

/** Runs the cleanup on a timer, beside the relay (switched off with it: tests drive the service themselves). */
class NotifyOutboxCleanupScheduler(
    private val cleanup: NotifyOutboxCleanupService,
) {
    @Scheduled(fixedDelayString = "\${taxfiller.identity.outbox.notify-cleanup-interval:PT1M}", initialDelayString = "PT30S")
    fun tick() {
        cleanup.run()
    }
}

@Configuration
@EnableScheduling
@ConditionalOnProperty(prefix = "taxfiller.identity.outbox", name = ["relay-enabled"], havingValue = "true", matchIfMissing = true)
class NotifyOutboxCleanupSchedulingConfig {
    @Bean
    fun notifyOutboxCleanupScheduler(cleanup: NotifyOutboxCleanupService): NotifyOutboxCleanupScheduler =
        NotifyOutboxCleanupScheduler(cleanup)
}
