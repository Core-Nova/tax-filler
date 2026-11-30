package bg.taxfiller.audit.config

import bg.taxfiller.audit.event.AuditConsumerLifecycle
import bg.taxfiller.audit.event.AuditJobs
import bg.taxfiller.audit.event.LocalDecisionRecorder
import bg.taxfiller.audit.mapper.AuditDtoMapper
import bg.taxfiller.audit.mapper.DecisionEntityMapper
import bg.taxfiller.audit.mapper.DecisionEventMapper
import bg.taxfiller.audit.repository.JdbcDecisionRecordRepository
import bg.taxfiller.audit.service.AccessHistoryService
import bg.taxfiller.audit.service.ChainVerificationService
import bg.taxfiller.audit.service.DecisionIngestService
import bg.taxfiller.audit.service.DecisionRecordService
import bg.taxfiller.audit.service.ErasureService
import bg.taxfiller.audit.service.RetentionService
import bg.taxfiller.messaging.TransactionRunner
import bg.taxfiller.security.authz.CataloguePolicyDecider
import bg.taxfiller.security.authz.DecisionRecorder
import bg.taxfiller.security.authz.PolicyDecider
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.boot.context.properties.EnableConfigurationProperties
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.scheduling.annotation.EnableScheduling
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.TransactionDefinition
import org.springframework.transaction.support.TransactionTemplate
import java.time.Clock

/** [TransactionRunner] on Spring's transaction manager. */
class SpringTransactionRunner(
    private val template: TransactionTemplate,
) : TransactionRunner {
    @Suppress("UNCHECKED_CAST")
    override fun <T> inTransaction(block: () -> T): T = template.execute { block() } as T
}

/** Wires interfaces to implementations. */
@Configuration
@EnableConfigurationProperties(AuditProperties::class)
class AuditConfig {
    @Bean
    fun clock(): Clock = Clock.systemUTC()

    @Bean
    fun policyDecider(): PolicyDecider = CataloguePolicyDecider()

    @Bean
    fun decisionRecordRepository(jdbc: JdbcClient): JdbcDecisionRecordRepository = JdbcDecisionRecordRepository(jdbc)

    @Bean
    fun decisionEntityMapper(): DecisionEntityMapper = DecisionEntityMapper()

    @Bean
    fun auditDtoMapper(): AuditDtoMapper = AuditDtoMapper()

    /** Every append in a transaction of its own, whatever the caller has open. */
    @Bean
    fun decisionRecordService(
        repository: JdbcDecisionRecordRepository,
        mapper: DecisionEntityMapper,
        transactions: PlatformTransactionManager,
        clock: Clock,
    ): DecisionRecordService {
        val template = TransactionTemplate(transactions).apply { propagationBehavior = TransactionDefinition.PROPAGATION_REQUIRES_NEW }
        return DecisionRecordService(repository, mapper, SpringTransactionRunner(template), clock)
    }

    @Bean
    fun decisionIngestService(
        json: ObjectMapper,
        records: DecisionRecordService,
    ): DecisionIngestService = DecisionIngestService(DecisionEventMapper(json), records)

    /** This service's own access decisions, written straight into the trail. */
    @Bean
    fun decisionRecorder(records: DecisionRecordService): DecisionRecorder = LocalDecisionRecorder(records)

    @Bean
    fun chainVerificationService(
        repository: JdbcDecisionRecordRepository,
        mapper: DecisionEntityMapper,
    ): ChainVerificationService = ChainVerificationService(repository, mapper)

    @Bean
    fun accessHistoryService(
        repository: JdbcDecisionRecordRepository,
        mapper: DecisionEntityMapper,
    ): AccessHistoryService = AccessHistoryService(repository, mapper)

    @Bean
    fun retentionService(
        repository: JdbcDecisionRecordRepository,
        props: AuditProperties,
        clock: Clock,
    ): RetentionService = RetentionService(repository, repository, clock, props.retentionYears)

    @Bean
    fun erasureService(repository: JdbcDecisionRecordRepository): ErasureService = ErasureService(repository)
}

/** The consumers run only with NATS on (`taxfiller.audit.nats.enabled`, off in tests). */
@Configuration
@ConditionalOnProperty(prefix = "taxfiller.audit.nats", name = ["enabled"], havingValue = "true", matchIfMissing = true)
class AuditConsumerConfig {
    @Bean
    fun auditConsumerLifecycle(
        props: AuditProperties,
        ingest: DecisionIngestService,
        erasure: ErasureService,
        json: ObjectMapper,
    ): AuditConsumerLifecycle = AuditConsumerLifecycle(props.nats.url, ingest, erasure, json)
}

/** The nightly jobs run only with `taxfiller.audit.jobs.enabled` (off in tests). */
@Configuration
@EnableScheduling
@ConditionalOnProperty(prefix = "taxfiller.audit.jobs", name = ["enabled"], havingValue = "true", matchIfMissing = true)
class AuditJobsConfig {
    @Bean
    fun auditJobs(
        verifier: ChainVerificationService,
        retention: RetentionService,
        clock: Clock,
    ): AuditJobs = AuditJobs(verifier, retention, clock)
}
