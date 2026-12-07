package bg.taxfiller.practice.config

import bg.taxfiller.practice.controller.RecordEndpoints
import bg.taxfiller.practice.event.PracticeEventRecorder
import bg.taxfiller.practice.mapper.RecordDataValidator
import bg.taxfiller.practice.mapper.RecordDtoMapper
import bg.taxfiller.practice.model.ActiveFirmSource
import bg.taxfiller.practice.model.RecordKinds
import bg.taxfiller.practice.service.AssignmentRules
import bg.taxfiller.practice.service.ClientBulkService
import bg.taxfiller.practice.service.ClientGroupRules
import bg.taxfiller.practice.service.ClientReferences
import bg.taxfiller.practice.service.ContactRules
import bg.taxfiller.practice.service.EntityRules
import bg.taxfiller.practice.service.FactRules
import bg.taxfiller.practice.service.FirmTransactions
import bg.taxfiller.practice.service.RecordAccessService
import bg.taxfiller.practice.service.RecordCommandService
import bg.taxfiller.practice.service.RecordQueryService
import bg.taxfiller.practice.service.RecordRulesRegistry
import bg.taxfiller.practice.service.RecordStore
import bg.taxfiller.practice.service.RecordTransitionService
import bg.taxfiller.practice.service.RecordViews
import bg.taxfiller.records.AccessProjection
import bg.taxfiller.security.authz.ResourceOwnerLoader
import bg.taxfiller.web.authz.PermissionGuard
import com.fasterxml.jackson.databind.ObjectMapper
import jakarta.validation.Validator
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import java.time.Clock

/** Wiring of the record types (slice A: client groups, entities, contacts, facts, assignments) and their services. */
@Configuration
class PracticeConfig {
    @Bean
    fun recordKinds(): RecordKinds = RecordKinds.ALL

    @Bean
    fun clientReferences(
        store: RecordStore,
        guard: PermissionGuard,
    ): ClientReferences = ClientReferences(store.reader, store.rows, guard)

    /** One rules object per record type; a new type registers its own here. */
    @Bean
    fun recordRules(
        store: RecordStore,
        clients: ClientReferences,
        projection: AccessProjection,
        events: PracticeEventRecorder,
    ): RecordRulesRegistry =
        RecordRulesRegistry(
            listOf(
                ClientGroupRules(store.reader, store.rows, events),
                EntityRules(clients, store.reader),
                ContactRules(clients),
                FactRules(clients),
                AssignmentRules(clients, store.reader, projection, events),
            ),
        )

    @Bean
    fun recordViews(
        store: RecordStore,
        rules: RecordRulesRegistry,
    ): RecordViews = RecordViews(store.reader, rules)

    @Bean
    fun recordCommandService(
        store: RecordStore,
        transactions: FirmTransactions,
        rules: RecordRulesRegistry,
        views: RecordViews,
        json: ObjectMapper,
        validator: Validator,
        clock: Clock,
    ): RecordCommandService = RecordCommandService(store, transactions, rules, views, RecordDataValidator(json, validator), json, clock)

    @Bean
    fun recordTransitionService(
        store: RecordStore,
        transactions: FirmTransactions,
        rules: RecordRulesRegistry,
        views: RecordViews,
        guard: PermissionGuard,
        clock: Clock,
    ): RecordTransitionService = RecordTransitionService(store, transactions, rules, views, guard, clock)

    @Bean
    fun recordQueryService(
        store: RecordStore,
        transactions: FirmTransactions,
        views: RecordViews,
    ): RecordQueryService = RecordQueryService(store, transactions, views)

    @Bean
    fun clientBulkService(
        store: RecordStore,
        transactions: FirmTransactions,
        commands: RecordCommandService,
        guard: PermissionGuard,
        json: ObjectMapper,
    ): ClientBulkService = ClientBulkService(store, transactions, commands, guard, json)

    /** The one `ResourceOwnerLoader`: the `/{id}` record of every type, in the caller's active firm. */
    @Bean
    fun recordAccess(
        kinds: RecordKinds,
        store: RecordStore,
        transactions: FirmTransactions,
        activeFirm: ActiveFirmSource,
    ): ResourceOwnerLoader = RecordAccessService(kinds, store.reader, store.rows, transactions, activeFirm)

    @Bean
    fun recordEndpoints(
        queries: RecordQueryService,
        commands: RecordCommandService,
        transitions: RecordTransitionService,
        json: ObjectMapper,
    ): RecordEndpoints = RecordEndpoints(queries, commands, transitions, RecordDtoMapper(json))
}
