package bg.taxfiller.compliance.config

import bg.taxfiller.compliance.controller.RecordEndpoints
import bg.taxfiller.compliance.crypto.AesGcmFieldCipher
import bg.taxfiller.compliance.crypto.KeyProviders
import bg.taxfiller.compliance.event.ComplianceEventRecorder
import bg.taxfiller.compliance.mapper.RecordDataValidator
import bg.taxfiller.compliance.mapper.RecordDtoMapper
import bg.taxfiller.compliance.mapper.RecordRowMapper
import bg.taxfiller.compliance.mapper.TrainingDtoMapper
import bg.taxfiller.compliance.model.ActiveFirmSource
import bg.taxfiller.compliance.model.FeatureFlags
import bg.taxfiller.compliance.model.FieldCipher
import bg.taxfiller.compliance.model.RecordDataShape
import bg.taxfiller.compliance.model.RecordKinds
import bg.taxfiller.compliance.model.RetentionPolicy
import bg.taxfiller.compliance.model.ReviewPolicy
import bg.taxfiller.compliance.model.RiskRatings
import bg.taxfiller.compliance.model.RiskScoring
import bg.taxfiller.compliance.model.ScreeningProvider
import bg.taxfiller.compliance.repository.ClientStatusStore
import bg.taxfiller.compliance.repository.JdbcAmlRoundRepository
import bg.taxfiller.compliance.repository.JdbcClientStatusRepository
import bg.taxfiller.compliance.repository.JdbcEvidenceRepository
import bg.taxfiller.compliance.repository.JdbcIdExpiryStore
import bg.taxfiller.compliance.repository.JdbcRecordRepository
import bg.taxfiller.compliance.repository.JdbcSweepRepository
import bg.taxfiller.compliance.repository.JdbcTrainingLogRepository
import bg.taxfiller.compliance.repository.SealedStore
import bg.taxfiller.compliance.service.AmlFileParts
import bg.taxfiller.compliance.service.AmlFileRules
import bg.taxfiller.compliance.service.AmlPartsService
import bg.taxfiller.compliance.service.AmlRetentionService
import bg.taxfiller.compliance.service.AmlRounds
import bg.taxfiller.compliance.service.ClientReferences
import bg.taxfiller.compliance.service.EvidenceReleases
import bg.taxfiller.compliance.service.FirmTransactions
import bg.taxfiller.compliance.service.IdExpiryService
import bg.taxfiller.compliance.service.ManualScreening
import bg.taxfiller.compliance.service.PlaceholderRiskScoring
import bg.taxfiller.compliance.service.RecordAccessService
import bg.taxfiller.compliance.service.RecordCommandService
import bg.taxfiller.compliance.service.RecordCore
import bg.taxfiller.compliance.service.RecordKindCatalogue
import bg.taxfiller.compliance.service.RecordQueryService
import bg.taxfiller.compliance.service.RecordRules
import bg.taxfiller.compliance.service.RecordRulesRegistry
import bg.taxfiller.compliance.service.RecordStore
import bg.taxfiller.compliance.service.RecordTransitionService
import bg.taxfiller.compliance.service.RecordViews
import bg.taxfiller.compliance.service.RetentionService
import bg.taxfiller.compliance.service.ReviewReminderService
import bg.taxfiller.compliance.service.SealedFields
import bg.taxfiller.compliance.service.SweepPorts
import bg.taxfiller.compliance.service.TrainingLogPorts
import bg.taxfiller.compliance.service.TrainingLogService
import bg.taxfiller.records.ActivityLog
import bg.taxfiller.records.IdempotencyStore
import bg.taxfiller.security.authz.ResourceOwnerLoader
import bg.taxfiller.web.authz.PermissionGuard
import com.fasterxml.jackson.databind.ObjectMapper
import jakarta.validation.Validator
import org.springframework.beans.factory.annotation.Value
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.simple.JdbcClient
import java.time.Clock

/** Wiring of the AML files: the field seal, the risk scoring, the review rules, the record services and the loader. */
@Configuration
class ComplianceConfig {
    @Bean
    fun recordKinds(): RecordKinds = RecordKinds.ALL

    @Bean
    fun recordKindCatalogue(kinds: RecordKinds): RecordKindCatalogue = RecordKindCatalogue(kinds)

    @Bean
    fun recordStore(
        repository: JdbcRecordRepository,
        rows: RecordRowMapper,
        jdbc: JdbcClient,
        clock: Clock,
    ): RecordStore = RecordStore(repository, repository, rows, ActivityLog(jdbc), IdempotencyStore(jdbc, clock))

    @Bean
    fun clientReferences(
        guard: PermissionGuard,
        statuses: ClientStatusStore,
    ): ClientReferences = ClientReferences(guard, statuses)

    /** AES-256-GCM under the field keys; the development key only behind a plain-http issuer (local runs and tests). */
    @Bean
    fun fieldCipher(
        props: ComplianceProperties,
        @Value("\${taxfiller.security.issuer}") issuer: String,
    ): FieldCipher = AesGcmFieldCipher(KeyProviders.create(props.crypto.fieldKeys, props.crypto.activeKey, issuer))

    @Bean
    fun sealedFields(
        store: SealedStore,
        cipher: FieldCipher,
        json: ObjectMapper,
    ): SealedFields = SealedFields(store, cipher, json)

    /** The demo's placeholder scoring `[verify]`; a checked rule set replaces this bean. */
    @Bean
    fun riskScoring(): RiskScoring = PlaceholderRiskScoring()

    @Bean
    fun reviewPolicy(props: ComplianceProperties): ReviewPolicy =
        ReviewPolicy(
            mapOf(RiskRatings.LOW to props.review.low, RiskRatings.MEDIUM to props.review.medium, RiskRatings.HIGH to props.review.high),
            props.review.extractMaxAge,
            props.review.reminderLead,
        )

    /** `[verify]`: the retention period of a former client's files and the most a partner may add, from config. */
    @Bean
    fun retentionPolicy(props: ComplianceProperties): RetentionPolicy =
        RetentionPolicy(props.retention.period, props.retention.maxExtension)

    /** PEP and sanctions screening by hand; a list provider would replace this bean. */
    @Bean
    fun screeningProvider(): ScreeningProvider = ManualScreening()

    @Bean
    fun amlFileParts(
        store: RecordStore,
        clients: ClientReferences,
        scoring: RiskScoring,
        evidence: EvidenceReleases,
        rounds: AmlRounds,
    ): AmlFileParts = AmlFileParts(store.reader, clients, scoring, rounds, evidence)

    /** Tells document-service when no AML file references a firm file any more. */
    @Bean
    fun evidenceReleases(
        jdbc: JdbcClient,
        events: ComplianceEventRecorder,
    ): EvidenceReleases = EvidenceReleases(JdbcEvidenceRepository(jdbc), events)

    /** The earlier review rounds of AML files, sealed like the files' answers. */
    @Bean
    fun amlRounds(
        jdbc: JdbcClient,
        transactions: FirmTransactions,
        sealed: SealedFields,
    ): AmlRounds = AmlRounds(JdbcAmlRoundRepository(jdbc), transactions, sealed)

    /** What practice-service last reported about each client's status. */
    @Bean
    fun clientStatusStore(jdbc: JdbcClient): ClientStatusStore = JdbcClientStatusRepository(jdbc)

    @Bean
    fun amlFileRules(
        parts: AmlFileParts,
        policy: ReviewPolicy,
        retention: RetentionPolicy,
        clock: Clock,
        json: ObjectMapper,
    ): RecordRules = AmlFileRules(parts, policy, retention, clock, json)

    /** One rules object per record type (the beans above); a new type registers its own as a bean. */
    @Bean
    fun recordRules(rules: List<RecordRules>): RecordRulesRegistry = RecordRulesRegistry(rules)

    /** Checks `data` against the type's `*Data` DTO. */
    @Bean
    fun recordDataShape(
        json: ObjectMapper,
        validator: Validator,
    ): RecordDataShape = RecordDataValidator(json, validator)

    @Bean
    fun recordViews(
        sealed: SealedFields,
        rules: RecordRulesRegistry,
    ): RecordViews = RecordViews(sealed, rules)

    @Bean
    fun recordCore(
        store: RecordStore,
        transactions: FirmTransactions,
        rules: RecordRulesRegistry,
        views: RecordViews,
        clock: Clock,
    ): RecordCore = RecordCore(store, transactions, rules, views, clock)

    @Bean
    fun recordCommandService(
        core: RecordCore,
        shape: RecordDataShape,
        json: ObjectMapper,
    ): RecordCommandService = RecordCommandService(core, shape, json)

    @Bean
    fun recordTransitionService(
        core: RecordCore,
        guard: PermissionGuard,
    ): RecordTransitionService = RecordTransitionService(core, guard)

    @Bean
    fun recordQueryService(
        store: RecordStore,
        transactions: FirmTransactions,
        views: RecordViews,
    ): RecordQueryService = RecordQueryService(store, transactions, views)

    @Bean
    fun amlPartsService(
        core: RecordCore,
        commands: RecordCommandService,
        policy: ReviewPolicy,
        screening: ScreeningProvider,
        json: ObjectMapper,
    ): AmlPartsService = AmlPartsService(core, commands, policy, screening, json)

    /** How long a partner has a file kept: a later date, a hold. */
    @Bean
    fun amlRetentionService(
        core: RecordCore,
        commands: RecordCommandService,
        policy: RetentionPolicy,
    ): AmlRetentionService = AmlRetentionService(core, commands, policy)

    @Bean
    fun trainingLogService(
        jdbc: JdbcClient,
        store: RecordStore,
        transactions: FirmTransactions,
        json: ObjectMapper,
        clock: Clock,
    ): TrainingLogService =
        TrainingLogService(TrainingLogPorts(JdbcTrainingLogRepository(jdbc), store.idempotency, store.activity), transactions, json, clock)

    @Bean
    fun sweepPorts(
        jdbc: JdbcClient,
        rounds: AmlRounds,
        evidence: EvidenceReleases,
    ): SweepPorts {
        val sweeps = JdbcSweepRepository(jdbc)
        return SweepPorts(sweeps, sweeps, sweeps, sweeps, rounds, evidence)
    }

    @Bean
    fun reviewReminderService(
        core: RecordCore,
        transitions: RecordTransitionService,
        ports: SweepPorts,
        events: ComplianceEventRecorder,
        policy: ReviewPolicy,
    ): ReviewReminderService = ReviewReminderService(core, transitions, ports, events, policy)

    /** AF33: identity documents near expiry (flag `firm.aml_id_expiry`). */
    @Bean
    fun idExpiryService(
        core: RecordCore,
        jdbc: JdbcClient,
        ports: SweepPorts,
        events: ComplianceEventRecorder,
        flags: FeatureFlags,
    ): IdExpiryService = IdExpiryService(core, JdbcIdExpiryStore(jdbc), ports.inactive, events, flags)

    @Bean
    fun retentionService(
        core: RecordCore,
        commands: RecordCommandService,
        ports: SweepPorts,
        policy: RetentionPolicy,
        statuses: ClientStatusStore,
    ): RetentionService = RetentionService(core, commands, ports, policy, statuses)

    /** The one `ResourceOwnerLoader`: the `/{id}` record or training entry in the caller's active firm. */
    @Bean
    fun recordAccess(
        kinds: RecordKinds,
        store: RecordStore,
        transactions: FirmTransactions,
        activeFirm: ActiveFirmSource,
        training: TrainingLogService,
    ): ResourceOwnerLoader = RecordAccessService(kinds, store.reader, store.rows, transactions, activeFirm, training)

    @Bean
    fun recordDtoMapper(json: ObjectMapper): RecordDtoMapper = RecordDtoMapper(json)

    @Bean
    fun trainingDtoMapper(): TrainingDtoMapper = TrainingDtoMapper()

    @Bean
    fun recordEndpoints(
        queries: RecordQueryService,
        commands: RecordCommandService,
        transitions: RecordTransitionService,
        mapper: RecordDtoMapper,
    ): RecordEndpoints = RecordEndpoints(queries, commands, transitions, mapper)
}
