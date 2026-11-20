package bg.taxfiller.notification.config

import bg.taxfiller.messaging.ConsumerRunner
import bg.taxfiller.messaging.ConsumerSettings
import bg.taxfiller.messaging.ErasureEvents
import bg.taxfiller.messaging.IdentityEvents
import bg.taxfiller.messaging.JdbcOutboxStore
import bg.taxfiller.messaging.JetStreamCommandPublisher
import bg.taxfiller.messaging.OutboxRelay
import bg.taxfiller.messaging.OutboxStore
import bg.taxfiller.messaging.TransactionRunner
import bg.taxfiller.notification.event.ErasureEventRecorder
import bg.taxfiller.notification.event.OutboxErasureEventRecorder
import bg.taxfiller.notification.event.OutboxScheduler
import bg.taxfiller.notification.event.UserDeletedConsumer
import bg.taxfiller.notification.event.UserDeletedListener
import bg.taxfiller.notification.repository.ErasureRepository
import bg.taxfiller.notification.repository.JdbcErasureRepository
import bg.taxfiller.notification.service.UserErasureService
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.beans.factory.annotation.Qualifier
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.jdbc.datasource.TransactionAwareDataSourceProxy
import org.springframework.scheduling.annotation.EnableScheduling
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.support.TransactionTemplate
import java.time.Clock
import javax.sql.DataSource

/** [TransactionRunner] on Spring's transaction manager. */
class SpringTransactionRunner(
    private val template: TransactionTemplate,
) : TransactionRunner {
    @Suppress("UNCHECKED_CAST")
    override fun <T> inTransaction(block: () -> T): T = template.execute { block() } as T
}

/** Wiring of the erasure of a deleted account (M14): repository, outbox and service. */
@Configuration
class ErasureConfig {
    @Bean
    fun transactionRunner(transactions: PlatformTransactionManager): TransactionRunner =
        SpringTransactionRunner(TransactionTemplate(transactions))

    @Bean
    fun erasureRepository(jdbc: JdbcClient): ErasureRepository = JdbcErasureRepository(jdbc)

    @Bean
    fun outboxStore(dataSource: DataSource): OutboxStore = JdbcOutboxStore(TransactionAwareDataSourceProxy(dataSource))

    @Bean
    fun erasureEventRecorder(
        outbox: OutboxStore,
        json: ObjectMapper,
    ): ErasureEventRecorder = OutboxErasureEventRecorder(outbox, json)

    @Bean
    fun userErasureService(
        erasures: ErasureRepository,
        events: ErasureEventRecorder,
        tx: TransactionRunner,
        clock: Clock,
    ): UserErasureService = UserErasureService(erasures, events, tx, clock)

    @Bean
    fun userDeletedListener(
        json: ObjectMapper,
        service: UserErasureService,
    ): UserDeletedListener = UserDeletedListener(json, service)

    /** Publishes on the IDENTITY stream (`user.>`), creating it if it is missing. Connects on first use. */
    @Bean(destroyMethod = "close")
    fun identityStreamPublisher(props: NotificationProperties): JetStreamCommandPublisher =
        JetStreamCommandPublisher(props.nats.url, "notification-service-erasure", IdentityEvents.streamSpec)

    @Bean
    fun outboxRelay(
        outbox: OutboxStore,
        @Qualifier("identityStreamPublisher") publisher: JetStreamCommandPublisher,
        tx: TransactionRunner,
        clock: Clock,
    ): OutboxRelay = OutboxRelay(outbox, publisher, tx, clock)
}

/** The consumer and the relay run only with `taxfiller.notification.erasure.enabled` (off in tests). */
@Configuration
@EnableScheduling
@ConditionalOnProperty(prefix = "taxfiller.notification.erasure", name = ["enabled"], havingValue = "true", matchIfMissing = true)
class ErasureRuntimeConfig {
    @Bean
    fun outboxScheduler(relay: OutboxRelay): OutboxScheduler = OutboxScheduler(relay)

    @Bean
    fun userDeletedConsumer(
        props: NotificationProperties,
        listener: UserDeletedListener,
    ): UserDeletedConsumer =
        UserDeletedConsumer(
            ConsumerRunner(
                props.nats.url,
                "notification-service-erasure",
                IdentityEvents.streamSpec,
                ConsumerSettings(ErasureEvents.STREAM, props.erasure.durable, ErasureEvents.USER_DELETED),
                listener::onEvent,
            ),
        )
}
