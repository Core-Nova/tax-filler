package bg.taxfiller.work.config

import bg.taxfiller.security.authz.ResourceOwnerLoader
import bg.taxfiller.web.authz.PermissionGuard
import bg.taxfiller.work.controller.RecordEndpoints
import bg.taxfiller.work.event.WorkEventRecorder
import bg.taxfiller.work.mapper.RecordDataValidator
import bg.taxfiller.work.mapper.RecordDtoMapper
import bg.taxfiller.work.model.ActiveFirmSource
import bg.taxfiller.work.model.FeatureFlags
import bg.taxfiller.work.model.RecordDataShape
import bg.taxfiller.work.model.RecordKinds
import bg.taxfiller.work.repository.ChecklistStore
import bg.taxfiller.work.repository.ConsumedEvents
import bg.taxfiller.work.service.BulkService
import bg.taxfiller.work.service.ChecklistService
import bg.taxfiller.work.service.ClientReferences
import bg.taxfiller.work.service.FirmTransactions
import bg.taxfiller.work.service.JobDependants
import bg.taxfiller.work.service.JobFactory
import bg.taxfiller.work.service.JobFactoryPorts
import bg.taxfiller.work.service.JobRules
import bg.taxfiller.work.service.RecordAccessService
import bg.taxfiller.work.service.RecordCommandService
import bg.taxfiller.work.service.RecordCore
import bg.taxfiller.work.service.RecordQueryService
import bg.taxfiller.work.service.RecordRules
import bg.taxfiller.work.service.RecordRulesRegistry
import bg.taxfiller.work.service.RecordStore
import bg.taxfiller.work.service.RecordTransitionService
import bg.taxfiller.work.service.RecordViews
import bg.taxfiller.work.service.TaskRules
import com.fasterxml.jackson.databind.ObjectMapper
import jakarta.validation.Validator
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import java.time.Clock

/** Wiring of the record types (jobs, tasks), checklists, bulk actions and the jobs the system makes. */
@Configuration
class WorkConfig {
    @Bean
    fun recordKinds(): RecordKinds = RecordKinds.ALL

    @Bean
    fun clientReferences(guard: PermissionGuard): ClientReferences = ClientReferences(guard)

    @Bean
    fun jobRules(
        store: RecordStore,
        clients: ClientReferences,
        checklists: ChecklistStore,
        events: WorkEventRecorder,
    ): RecordRules = JobRules(clients, JobDependants(store, checklists), events)

    @Bean
    fun taskRules(
        store: RecordStore,
        clients: ClientReferences,
    ): RecordRules = TaskRules(clients, store.reader)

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
    fun recordViews(): RecordViews = RecordViews()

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
    fun bulkService(
        core: RecordCore,
        commands: RecordCommandService,
        transitions: RecordTransitionService,
        guard: PermissionGuard,
        json: ObjectMapper,
    ): BulkService = BulkService(core, commands, transitions, guard, json)

    @Bean
    fun checklistService(
        core: RecordCore,
        checklists: ChecklistStore,
    ): ChecklistService = ChecklistService(core, checklists)

    @Bean
    fun jobFactory(
        core: RecordCore,
        commands: RecordCommandService,
        consumed: ConsumedEvents,
        flags: FeatureFlags,
        json: ObjectMapper,
    ): JobFactory = JobFactory(core, commands, JobFactoryPorts(consumed, flags, json))

    /** The one `ResourceOwnerLoader`: the `/{id}` record of every type, in the caller's active firm. */
    @Bean
    fun recordAccess(
        kinds: RecordKinds,
        store: RecordStore,
        transactions: FirmTransactions,
        activeFirm: ActiveFirmSource,
    ): ResourceOwnerLoader = RecordAccessService(kinds, store.reader, store.rows, transactions, activeFirm)

    @Bean
    fun recordDtoMapper(json: ObjectMapper): RecordDtoMapper = RecordDtoMapper(json)

    @Bean
    fun recordEndpoints(
        queries: RecordQueryService,
        commands: RecordCommandService,
        transitions: RecordTransitionService,
        bulk: BulkService,
        mapper: RecordDtoMapper,
    ): RecordEndpoints = RecordEndpoints(queries, commands, transitions, bulk, mapper)
}
