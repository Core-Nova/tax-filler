package bg.taxfiller.identity.config

import bg.taxfiller.identity.event.EmailCommandChannel
import bg.taxfiller.identity.event.NotifyInactivityNotifier
import bg.taxfiller.identity.model.FeatureFlags
import bg.taxfiller.identity.model.InactivityPurgeSettings
import bg.taxfiller.identity.model.PurgeHold
import bg.taxfiller.identity.model.PurgeOutcome
import bg.taxfiller.identity.repository.AccountErasureRepository
import bg.taxfiller.identity.repository.InactiveAccountRepository
import bg.taxfiller.identity.service.AccountErasureService
import bg.taxfiller.identity.service.InactiveAccountPurgeService
import bg.taxfiller.identity.service.InactivityMetrics
import bg.taxfiller.identity.service.InactivityNotifier
import bg.taxfiller.identity.service.InactivityPurgePorts
import bg.taxfiller.security.authz.DecisionRecorder
import io.micrometer.core.instrument.Gauge
import io.micrometer.core.instrument.MeterRegistry
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.ObjectProvider
import org.springframework.beans.factory.annotation.Qualifier
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.dao.DataAccessException
import org.springframework.scheduling.annotation.EnableScheduling
import org.springframework.scheduling.annotation.Scheduled
import org.springframework.transaction.PlatformTransactionManager
import java.time.Clock
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicLong

/** V17: wiring of the inactivity purge (settings, the warning e-mail through the outbox, metrics, the service). */
@Configuration
class InactivityPurgeConfig {
    @Bean
    fun inactivityPurgeSettings(props: IdentityProperties): InactivityPurgeSettings =
        InactivityPurgeSettings(props.inactiveAccount.periodDays, props.inactiveAccount.warningDays, props.inactiveAccount.batchSize)

    @Bean
    fun inactivityNotifier(
        @Qualifier("outboxEmailChannel") channel: EmailCommandChannel,
        props: IdentityProperties,
    ): InactivityNotifier = NotifyInactivityNotifier(channel, props)

    @Bean
    fun inactivityMetrics(registry: ObjectProvider<MeterRegistry>): InactivityMetrics =
        registry.ifAvailable?.let { MicrometerInactivityMetrics(it) } ?: InactivityMetrics.NONE

    @Bean
    @Suppress("LongParameterList") // wiring: every collaborator is a bean
    fun inactiveAccountPurgeService(
        accounts: InactiveAccountRepository,
        erasureRows: AccountErasureRepository,
        erasure: AccountErasureService,
        notifier: InactivityNotifier,
        audit: DecisionRecorder,
        metrics: InactivityMetrics,
        transactions: PlatformTransactionManager,
        clock: Clock,
        settings: InactivityPurgeSettings,
    ): InactiveAccountPurgeService =
        InactiveAccountPurgeService(
            InactivityPurgePorts(accounts, erasureRows, erasure, notifier, audit, metrics),
            transactions,
            clock,
            settings,
        )
}

/**
 * Micrometer form of [InactivityMetrics]: counter `taxfiller.identity.inactivity.purge` (tag `outcome`) and gauge
 * `taxfiller.identity.inactivity.held` (tag `reason`). Tags are fixed codes, never an account.
 */
class MicrometerInactivityMetrics(
    private val registry: MeterRegistry,
) : InactivityMetrics {
    private val held = ConcurrentHashMap<PurgeHold, AtomicLong>()

    override fun counted(
        outcome: PurgeOutcome,
        count: Int,
    ) {
        if (count > 0) registry.counter(PURGED, "outcome", outcome.tag).increment(count.toDouble())
    }

    override fun held(counts: Map<PurgeHold, Long>) {
        counts.forEach { (reason, value) -> gauge(reason).set(value) }
    }

    private fun gauge(reason: PurgeHold): AtomicLong =
        held.computeIfAbsent(reason) { key ->
            AtomicLong().also { value -> Gauge.builder(HELD, value) { it.get().toDouble() }.tag("reason", key.tag).register(registry) }
        }

    private companion object {
        const val PURGED = "taxfiller.identity.inactivity.purge"
        const val HELD = "taxfiller.identity.inactivity.held"
    }
}

/**
 * Runs the purge on a timer, every replica (the row claims and locks keep two replicas from acting on one account), only
 * with the flag `privacy.inactivity_purge` on: off (the default), nothing is warned or deleted.
 */
class InactiveAccountPurgeJob(
    private val service: InactiveAccountPurgeService,
    private val flags: FeatureFlags,
) {
    private val log = LoggerFactory.getLogger(InactiveAccountPurgeJob::class.java)

    @Scheduled(fixedDelayString = "\${taxfiller.identity.inactive-account.interval:PT6H}", initialDelayString = "PT5M")
    fun tick() {
        if (!flags.enabled(FeatureFlags.INACTIVITY_PURGE)) return
        try {
            service.run()
        } catch (e: DataAccessException) {
            log.warn("inactivity purge run failed error={}", e.javaClass.simpleName)
        }
    }
}

@Configuration
@EnableScheduling
@ConditionalOnProperty(prefix = "taxfiller.identity.inactive-account", name = ["enabled"], havingValue = "true", matchIfMissing = true)
class InactiveAccountPurgeJobConfig {
    @Bean
    fun inactiveAccountPurgeJob(
        service: InactiveAccountPurgeService,
        flags: FeatureFlags,
    ): InactiveAccountPurgeJob = InactiveAccountPurgeJob(service, flags)
}
