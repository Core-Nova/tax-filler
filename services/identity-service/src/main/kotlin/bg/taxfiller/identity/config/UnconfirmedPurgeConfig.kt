package bg.taxfiller.identity.config

import bg.taxfiller.identity.mapper.PurgeAuditMapper
import bg.taxfiller.identity.model.FeatureFlags
import bg.taxfiller.identity.model.UnconfirmedPurgeSettings
import bg.taxfiller.identity.repository.AccountErasureRepository
import bg.taxfiller.identity.repository.UnconfirmedAccountRepository
import bg.taxfiller.identity.service.AccountErasureService
import bg.taxfiller.identity.service.PurgeSteps
import bg.taxfiller.identity.service.UnconfirmedAccountPurgeService
import bg.taxfiller.identity.service.UnconfirmedPurgeCounter
import bg.taxfiller.security.authz.DecisionRecorder
import io.micrometer.core.instrument.MeterRegistry
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.ObjectProvider
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.dao.DataAccessException
import org.springframework.scheduling.annotation.EnableScheduling
import org.springframework.scheduling.annotation.Scheduled
import org.springframework.transaction.PlatformTransactionManager
import java.time.Clock

/** V49: wiring of the deletion of accounts whose address was never confirmed. */
@Configuration
class UnconfirmedPurgeConfig {
    @Bean
    fun unconfirmedPurgeSettings(props: IdentityProperties): UnconfirmedPurgeSettings =
        UnconfirmedPurgeSettings(props.unconfirmedAccount.periodDays, props.unconfirmedAccount.batchSize)

    @Bean
    fun unconfirmedPurgeSteps(
        erasureRows: AccountErasureRepository,
        erasure: AccountErasureService,
        audit: DecisionRecorder,
        transactions: PlatformTransactionManager,
    ): PurgeSteps = PurgeSteps(erasureRows, erasure, audit, transactions, PurgeAuditMapper.UNCONFIRMED)

    /** Counter `taxfiller.identity.unconfirmed.purge`, tag `outcome`; fixed codes, never an account. */
    @Bean
    fun unconfirmedPurgeCounter(registry: ObjectProvider<MeterRegistry>): UnconfirmedPurgeCounter =
        UnconfirmedPurgeCounter { outcome, count ->
            registry.ifAvailable { it.counter(PURGED, "outcome", outcome.tag).increment(count.toDouble()) }
        }

    @Bean
    fun unconfirmedAccountPurgeService(
        accounts: UnconfirmedAccountRepository,
        unconfirmedPurgeSteps: PurgeSteps,
        counter: UnconfirmedPurgeCounter,
        clock: Clock,
        settings: UnconfirmedPurgeSettings,
    ): UnconfirmedAccountPurgeService = UnconfirmedAccountPurgeService(accounts, unconfirmedPurgeSteps, counter, clock, settings)

    private companion object {
        const val PURGED = "taxfiller.identity.unconfirmed.purge"
    }
}

/**
 * Runs the purge on a timer, every replica (the row lock keeps two from acting on one account), only with the flag
 * `privacy.unconfirmed_purge` on: off (the default), nothing is deleted.
 */
class UnconfirmedAccountPurgeJob(
    private val service: UnconfirmedAccountPurgeService,
    private val flags: FeatureFlags,
) {
    private val log = LoggerFactory.getLogger(UnconfirmedAccountPurgeJob::class.java)

    @Scheduled(fixedDelayString = "\${taxfiller.identity.unconfirmed-account.interval:PT6H}", initialDelayString = "PT7M")
    fun tick() {
        if (!flags.enabled(FeatureFlags.UNCONFIRMED_PURGE)) return
        try {
            service.run()
        } catch (e: DataAccessException) {
            log.warn("unconfirmed account purge run failed error={}", e.javaClass.simpleName)
        }
    }
}

@Configuration
@EnableScheduling
@ConditionalOnProperty(prefix = "taxfiller.identity.unconfirmed-account", name = ["enabled"], havingValue = "true", matchIfMissing = true)
class UnconfirmedAccountPurgeJobConfig {
    @Bean
    fun unconfirmedAccountPurgeJob(
        service: UnconfirmedAccountPurgeService,
        flags: FeatureFlags,
    ): UnconfirmedAccountPurgeJob = UnconfirmedAccountPurgeJob(service, flags)
}
