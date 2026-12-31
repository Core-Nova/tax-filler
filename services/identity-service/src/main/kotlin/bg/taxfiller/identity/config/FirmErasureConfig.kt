package bg.taxfiller.identity.config

import bg.taxfiller.identity.event.FirmErasureEventRecorder
import bg.taxfiller.identity.event.FirmErasureReplyListener
import bg.taxfiller.identity.event.GrantEventRecorder
import bg.taxfiller.identity.event.OutboxFirmErasureEventRecorder
import bg.taxfiller.identity.model.ExpectedFirmErasureServices
import bg.taxfiller.identity.model.FeatureFlags
import bg.taxfiller.identity.model.FirmErasureTimes
import bg.taxfiller.identity.repository.FirmPartnerRepository
import bg.taxfiller.identity.repository.IdentityErasure
import bg.taxfiller.identity.repository.IdentityErasurePolicy
import bg.taxfiller.identity.repository.MembershipRepository
import bg.taxfiller.identity.service.FirmErasureGate
import bg.taxfiller.identity.service.FirmErasurePace
import bg.taxfiller.identity.service.FirmErasureProgressService
import bg.taxfiller.identity.service.FirmErasureTellers
import bg.taxfiller.identity.service.RecentSignIn
import bg.taxfiller.messaging.ConsumerRunner
import bg.taxfiller.messaging.ConsumerSettings
import bg.taxfiller.messaging.FirmErasureEvents
import bg.taxfiller.messaging.OutboxStore
import bg.taxfiller.records.FirmScope
import bg.taxfiller.records.erasure.ErasureParts
import bg.taxfiller.records.erasure.ErasureRuns
import bg.taxfiller.records.erasure.ScopeErasureService
import com.fasterxml.jackson.databind.ObjectMapper
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Qualifier
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.boot.context.properties.ConfigurationProperties
import org.springframework.boot.context.properties.EnableConfigurationProperties
import org.springframework.context.SmartLifecycle
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.dao.DataAccessException
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.scheduling.annotation.EnableScheduling
import org.springframework.scheduling.annotation.Scheduled
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.support.TransactionTemplate
import java.time.Clock
import java.time.Duration

/**
 * `taxfiller.identity.firm-erasure` (V48, ADR 0007). The two waiting times are PROPOSALS for the owner [30 and 7 days].
 * [expectedServices] are those that hold a firm's data; one that has no code for it yet stays on the list, so that nothing
 * starts before it answers.
 */
@ConfigurationProperties("taxfiller.identity.firm-erasure")
data class FirmErasureProperties(
    val expectedServices: List<String> = emptyList(),
    val firmWaiting: Duration = Duration.ofDays(30),
    val clientWaiting: Duration = Duration.ofDays(7),
    val confirmWithin: Duration = Duration.ofDays(7),
    val ownConfirmationAfter: Duration = Duration.ofDays(1),
    val askEvery: Duration = Duration.ofDays(1),
    val announceEvery: Duration = Duration.ofDays(1),
    val overdueAfter: Duration = Duration.ofDays(3),
    /** The consumers of the services' replies and the job; tests switch them off. */
    val jobsEnabled: Boolean = true,
) {
    init {
        require(expectedServices.isNotEmpty()) { "taxfiller.identity.firm-erasure.expected-services must name the firm services" }
    }
}

/** Wiring of the deletion of a firm or a client group: the request, its progress and identity's own part. */
@Configuration
@EnableConfigurationProperties(FirmErasureProperties::class)
class FirmErasureConfig {
    @Bean
    fun expectedFirmErasureServices(props: FirmErasureProperties): ExpectedFirmErasureServices =
        ExpectedFirmErasureServices(props.expectedServices.map { it.trim() }.filter { it.isNotEmpty() })

    @Bean
    fun firmErasureTimes(props: FirmErasureProperties): FirmErasureTimes =
        FirmErasureTimes(
            props.firmWaiting,
            props.clientWaiting,
            props.confirmWithin,
            props.ownConfirmationAfter,
            props.askEvery,
            props.announceEvery,
            props.overdueAfter,
        )

    @Bean
    fun firmErasureEventRecorder(
        @Qualifier("identityOutboxStore") outbox: OutboxStore,
        json: ObjectMapper,
    ): FirmErasureEventRecorder = OutboxFirmErasureEventRecorder(outbox, json)

    @Bean
    fun firmErasureGate(
        flags: FeatureFlags,
        recent: RecentSignIn,
        memberships: MembershipRepository,
        partners: FirmPartnerRepository,
        times: FirmErasureTimes,
    ): FirmErasureGate = FirmErasureGate(flags, recent, memberships, partners, times)

    @Bean
    fun firmErasurePace(
        flags: FeatureFlags,
        events: FirmErasureEventRecorder,
        times: FirmErasureTimes,
    ): FirmErasurePace = FirmErasurePace(flags, events, times)

    /** identity's own part: the same library as in every firm service, started by the request instead of by an event. */
    @Bean
    fun scopeErasureService(
        jdbc: JdbcClient,
        transactions: PlatformTransactionManager,
        @Qualifier("identityOutboxStore") outbox: OutboxStore,
        json: ObjectMapper,
        clock: Clock,
    ): ScopeErasureService {
        val parts = ErasureParts(ErasureRuns(jdbc, json), TransactionTemplate(transactions), FirmScope(jdbc), outbox, json, clock)
        return ScopeErasureService(IdentityErasure.SERVICE, IdentityErasure.PLAN, IdentityErasurePolicy(jdbc), parts)
    }

    @Bean
    fun firmErasureTellers(
        own: ScopeErasureService,
        services: FirmErasureEventRecorder,
        grants: GrantEventRecorder,
    ): FirmErasureTellers = FirmErasureTellers(own, services, grants)

    @Bean
    fun firmErasureReplyListener(
        json: ObjectMapper,
        progress: FirmErasureProgressService,
    ): FirmErasureReplyListener = FirmErasureReplyListener(json, progress)
}

/** The durable consumers of what the services answer and confirm, on while the application is up. */
class FirmErasureReplyConsumers(
    private val runners: List<ConsumerRunner>,
) : SmartLifecycle {
    override fun start() = runners.forEach { it.start() }

    override fun stop() = runners.forEach { it.close() }

    override fun isRunning(): Boolean = runners.any { it.running }
}

/** Moves the requests on and runs identity's own part, on every replica (rows are locked and claimed). */
class FirmErasureJob(
    private val progress: FirmErasureProgressService,
    private val own: ScopeErasureService,
) {
    private val log = LoggerFactory.getLogger(FirmErasureJob::class.java)

    @Scheduled(fixedDelayString = "\${taxfiller.identity.firm-erasure.interval:PT5M}", initialDelayString = "PT1M")
    fun progress() = guarded { progress.tick() }

    @Scheduled(fixedDelayString = "\${taxfiller.identity.firm-erasure.own-interval:PT15S}", initialDelayString = "PT1M")
    fun own() = guarded { own.runDue() }

    private fun guarded(work: () -> Unit) {
        try {
            work()
        } catch (e: DataAccessException) {
            log.warn("firm deletion run failed error={}", e.javaClass.simpleName)
        }
    }
}

@Configuration
@EnableScheduling
@ConditionalOnProperty(prefix = "taxfiller.identity.firm-erasure", name = ["jobs-enabled"], havingValue = "true", matchIfMissing = true)
class FirmErasureJobConfig {
    @Bean
    fun firmErasureJob(
        progress: FirmErasureProgressService,
        own: ScopeErasureService,
    ): FirmErasureJob = FirmErasureJob(progress, own)

    @Bean
    fun firmErasureReplyConsumers(
        identity: IdentityProperties,
        listener: FirmErasureReplyListener,
    ): FirmErasureReplyConsumers {
        val stream = FirmErasureEvents.streamSpec
        val answered = ConsumerSettings(stream.name, "identity-firm-erasure-answered", FirmErasureEvents.ANSWERED)
        val completed = ConsumerSettings(stream.name, "identity-firm-erasure-completed", FirmErasureEvents.COMPLETED)
        return FirmErasureReplyConsumers(
            listOf(
                ConsumerRunner(identity.natsUrl, "identity-service-firm-erasure-answered", stream, answered, listener::onAnswered),
                ConsumerRunner(identity.natsUrl, "identity-service-firm-erasure-completed", stream, completed, listener::onCompleted),
            ),
        )
    }
}
