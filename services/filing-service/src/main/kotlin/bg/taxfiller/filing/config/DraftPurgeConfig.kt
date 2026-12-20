package bg.taxfiller.filing.config

import bg.taxfiller.filing.event.DraftEventRecorder
import bg.taxfiller.filing.event.OutboxDraftEventRecorder
import bg.taxfiller.filing.model.DraftOutcome
import bg.taxfiller.filing.model.DraftPurgeSettings
import bg.taxfiller.filing.model.FeatureFlags
import bg.taxfiller.filing.repository.DraftPurgeRepository
import bg.taxfiller.filing.repository.OutboxRepository
import bg.taxfiller.filing.service.DraftPurgeMetrics
import bg.taxfiller.filing.service.DraftPurgeService
import com.fasterxml.jackson.databind.ObjectMapper
import io.micrometer.core.instrument.MeterRegistry
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.ObjectProvider
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.boot.context.properties.ConfigurationProperties
import org.springframework.boot.context.properties.EnableConfigurationProperties
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.dao.DataAccessException
import org.springframework.scheduling.annotation.EnableScheduling
import org.springframework.scheduling.annotation.Scheduled
import org.springframework.transaction.PlatformTransactionManager
import java.time.Clock

/**
 * `taxfiller.filing.draft` (V17): an own unfinished return unchanged for [periodDays] is deleted, after a warning
 * [warningDays] before; [statuses] are the statuses that count as unfinished. Both day counts are proposals for the owner
 * [365 and 30]. The job runs every `interval` while [enabled] (tests: false), and acts only with the flag
 * `privacy.draft_purge` on.
 */
@ConfigurationProperties("taxfiller.filing.draft")
data class DraftPurgeProperties(
    val enabled: Boolean = true,
    val periodDays: Long = 365,
    val warningDays: Long = 30,
    val batchSize: Int = 100,
    val statuses: List<String> = DraftPurgeSettings.DEFAULT_STATUSES,
)

@Configuration
@EnableConfigurationProperties(DraftPurgeProperties::class)
class DraftPurgeConfig {
    @Bean
    fun draftPurgeSettings(props: DraftPurgeProperties): DraftPurgeSettings =
        DraftPurgeSettings(props.periodDays, props.warningDays, props.batchSize, props.statuses)

    @Bean
    fun draftEventRecorder(
        outbox: OutboxRepository,
        json: ObjectMapper,
        clock: Clock,
    ): DraftEventRecorder = OutboxDraftEventRecorder(outbox, json, clock)

    @Bean
    fun draftPurgeMetrics(registry: ObjectProvider<MeterRegistry>): DraftPurgeMetrics {
        val meters = registry.ifAvailable ?: return DraftPurgeMetrics.NONE
        return DraftPurgeMetrics { outcome, count -> countInto(meters, outcome, count) }
    }

    @Bean
    @Suppress("LongParameterList") // wiring: every collaborator is a bean
    fun draftPurgeService(
        drafts: DraftPurgeRepository,
        events: DraftEventRecorder,
        transactions: PlatformTransactionManager,
        clock: Clock,
        settings: DraftPurgeSettings,
        metrics: DraftPurgeMetrics,
    ): DraftPurgeService = DraftPurgeService(drafts, events, transactions, clock, settings, metrics)

    private fun countInto(
        meters: MeterRegistry,
        outcome: DraftOutcome,
        count: Int,
    ) {
        // counter taxfiller.filing.draft.purge, tag outcome: fixed codes, never a case or a person
        if (count > 0) meters.counter("taxfiller.filing.draft.purge", "outcome", outcome.tag).increment(count.toDouble())
    }
}

/** Runs the draft purge on a timer, every replica (claims and row locks keep them apart), only with `privacy.draft_purge` on. */
class DraftPurgeJob(
    private val service: DraftPurgeService,
    private val flags: FeatureFlags,
) {
    private val log = LoggerFactory.getLogger(DraftPurgeJob::class.java)

    @Scheduled(fixedDelayString = "\${taxfiller.filing.draft.interval:PT6H}", initialDelayString = "PT5M")
    fun tick() {
        if (!flags.enabled(FeatureFlags.DRAFT_PURGE, null)) return
        try {
            service.run()
        } catch (e: DataAccessException) {
            log.warn("draft purge run failed error={}", e.javaClass.simpleName)
        }
    }
}

@Configuration
@EnableScheduling
@ConditionalOnProperty(prefix = "taxfiller.filing.draft", name = ["enabled"], havingValue = "true", matchIfMissing = true)
class DraftPurgeJobConfig {
    @Bean
    fun draftPurgeJob(
        service: DraftPurgeService,
        flags: FeatureFlags,
    ): DraftPurgeJob = DraftPurgeJob(service, flags)
}
