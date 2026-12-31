package bg.taxfiller.practice.config

import bg.taxfiller.common.CurrencyCalendar
import bg.taxfiller.practice.controller.RecordEndpoints
import bg.taxfiller.practice.event.PracticeEventRecorder
import bg.taxfiller.practice.mapper.RecordDataValidator
import bg.taxfiller.practice.mapper.RecordDtoMapper
import bg.taxfiller.practice.model.ActiveFirmSource
import bg.taxfiller.practice.model.ClientGroupKind
import bg.taxfiller.practice.model.ConsumerHolds
import bg.taxfiller.practice.model.EntityKind
import bg.taxfiller.practice.model.FeatureFlags
import bg.taxfiller.practice.model.RecordDataShape
import bg.taxfiller.practice.model.RecordKinds
import bg.taxfiller.practice.repository.AmlClearances
import bg.taxfiller.practice.repository.ContactConsents
import bg.taxfiller.practice.repository.JdbcAmlClearances
import bg.taxfiller.practice.service.AmlGate
import bg.taxfiller.practice.service.AssignmentRules
import bg.taxfiller.practice.service.ClientActivation
import bg.taxfiller.practice.service.ClientBulkService
import bg.taxfiller.practice.service.ClientGroupRules
import bg.taxfiller.practice.service.ClientReferences
import bg.taxfiller.practice.service.ContactRules
import bg.taxfiller.practice.service.EngagementEffects
import bg.taxfiller.practice.service.EngagementEvents
import bg.taxfiller.practice.service.EngagementPeriods
import bg.taxfiller.practice.service.EngagementRules
import bg.taxfiller.practice.service.EntityRules
import bg.taxfiller.practice.service.FactRules
import bg.taxfiller.practice.service.FeeTermsRules
import bg.taxfiller.practice.service.FirmTransactions
import bg.taxfiller.practice.service.FlaggedAmlGate
import bg.taxfiller.practice.service.FormerClientPortal
import bg.taxfiller.practice.service.NewsConsentRules
import bg.taxfiller.practice.service.PortalAccessWriter
import bg.taxfiller.practice.service.ProposalRules
import bg.taxfiller.practice.service.RecordAccessService
import bg.taxfiller.practice.service.RecordCommandService
import bg.taxfiller.practice.service.RecordCore
import bg.taxfiller.practice.service.RecordKindCatalogue
import bg.taxfiller.practice.service.RecordQueryService
import bg.taxfiller.practice.service.RecordRules
import bg.taxfiller.practice.service.RecordRulesRegistry
import bg.taxfiller.practice.service.RecordStore
import bg.taxfiller.practice.service.RecordTransitionService
import bg.taxfiller.practice.service.RecordViews
import bg.taxfiller.practice.service.SearchFeedRules
import bg.taxfiller.practice.service.ServiceCatalogue
import bg.taxfiller.practice.service.ServiceRules
import bg.taxfiller.records.AccessProjection
import bg.taxfiller.security.authz.ResourceOwnerLoader
import bg.taxfiller.web.authz.PermissionGuard
import com.fasterxml.jackson.databind.ObjectMapper
import jakarta.validation.Validator
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.simple.JdbcClient
import java.time.Clock

/**
 * Wiring of the record types (client groups, entities, contacts, facts, assignments, catalogue services, engagements,
 * proposals) and their services.
 */
@Configuration
class PracticeConfig {
    private companion object {
        /** The search feed's type of a contact. */
        const val SEARCH_PERSON = "person"
    }

    @Bean
    fun recordKinds(): RecordKinds = RecordKinds.ALL

    @Bean
    fun recordKindCatalogue(kinds: RecordKinds): RecordKindCatalogue = RecordKindCatalogue(kinds)

    @Bean
    fun serviceCatalogue(store: RecordStore): ServiceCatalogue = ServiceCatalogue(store.reader, store.rows)

    @Bean
    fun engagementEvents(
        catalogue: ServiceCatalogue,
        events: PracticeEventRecorder,
    ): EngagementEvents = EngagementEvents(EngagementPeriods(catalogue), events)

    @Bean
    fun engagementEffects(
        events: EngagementEvents,
        activation: ClientActivation,
        holds: ConsumerHolds,
        gate: AmlGate,
    ): EngagementEffects = EngagementEffects(events, activation, holds, gate)

    @Bean
    fun clientActivation(
        store: RecordStore,
        events: PracticeEventRecorder,
        clock: Clock,
        gate: AmlGate,
    ): ClientActivation = ClientActivation(store, events, clock, gate)

    /** `client_aml_gate`: approved AML files and the prospects waiting for one. */
    @Bean
    fun amlClearances(jdbc: JdbcClient): AmlClearances = JdbcAmlClearances(jdbc)

    /** The AML gate behind `firm.aml_required`. */
    @Bean
    fun amlGate(
        flags: FeatureFlags,
        clearances: AmlClearances,
        clock: Clock,
    ): AmlGate = FlaggedAmlGate(flags, clearances, clock)

    @Bean
    fun clientReferences(
        store: RecordStore,
        guard: PermissionGuard,
    ): ClientReferences = ClientReferences(store.reader, store.rows, guard)

    @Bean
    fun clientGroupRules(
        store: RecordStore,
        events: PracticeEventRecorder,
        flags: FeatureFlags,
        portal: PortalAccessWriter,
    ): RecordRules =
        SearchFeedRules(
            ClientGroupRules(store.reader, store.rows, events, FormerClientPortal(flags, portal)),
            ClientGroupKind.type,
            events,
        )

    @Bean
    fun entityRules(
        store: RecordStore,
        clients: ClientReferences,
        events: PracticeEventRecorder,
        clock: Clock,
    ): RecordRules = SearchFeedRules(EntityRules(clients, store.reader, clock), EntityKind.type, events)

    @Bean
    fun contactRules(
        store: RecordStore,
        clients: ClientReferences,
        portal: PortalAccessWriter,
        events: PracticeEventRecorder,
        news: ContactNews,
    ): RecordRules =
        SearchFeedRules(NewsConsentRules(ContactRules(clients, portal, store.reader), news.consents, news.flags), SEARCH_PERSON, events)

    /** AF56: what a contact's read adds, the firm-news consent, and the flag it is behind. */
    data class ContactNews(
        val consents: ContactConsents,
        val flags: FeatureFlags,
    )

    @Bean
    fun contactNews(
        consents: ContactConsents,
        flags: FeatureFlags,
    ): ContactNews = ContactNews(consents, flags)

    @Bean
    fun factRules(
        store: RecordStore,
        clients: ClientReferences,
        flags: FeatureFlags,
    ): RecordRules = FactRules(clients, store.reader, flags)

    @Bean
    fun assignmentRules(
        store: RecordStore,
        clients: ClientReferences,
        projection: AccessProjection,
        events: PracticeEventRecorder,
    ): RecordRules = AssignmentRules(clients, store.reader, projection, events)

    @Bean
    fun serviceRules(
        store: RecordStore,
        catalogue: ServiceCatalogue,
    ): RecordRules = ServiceRules(catalogue, store.reader)

    /** The currency of each year's fees (CY06), from `taxfiller.practice.currency-since`. */
    @Bean
    fun currencyCalendar(props: PracticeProperties): CurrencyCalendar = CurrencyCalendar(props.currencySince)

    @Bean
    @Suppress("LongParameterList") // wiring: every collaborator is a bean
    fun engagementRules(
        store: RecordStore,
        clients: ClientReferences,
        catalogue: ServiceCatalogue,
        effects: EngagementEffects,
        clock: Clock,
        terms: FeeTermsRules,
    ): RecordRules = EngagementRules(clients, store.reader, catalogue, effects, clock, terms)

    @Bean
    fun proposalRules(
        store: RecordStore,
        clients: ClientReferences,
        catalogue: ServiceCatalogue,
        terms: FeeTermsRules,
    ): RecordRules = ProposalRules(clients, store.reader, catalogue, terms)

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
        store: RecordStore,
        rules: RecordRulesRegistry,
    ): RecordViews = RecordViews(store.reader, rules)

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
