package bg.taxfiller.work.config

import bg.taxfiller.common.CurrencyCalendar
import bg.taxfiller.records.AbsenceProjection
import bg.taxfiller.records.ProjectionClock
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
import bg.taxfiller.work.repository.BillingHolds
import bg.taxfiller.work.repository.ChecklistStore
import bg.taxfiller.work.repository.ConsumedEvents
import bg.taxfiller.work.repository.JdbcBillingHolds
import bg.taxfiller.work.repository.MemberCalendar
import bg.taxfiller.work.repository.PortalDirectory
import bg.taxfiller.work.service.AbsenceRouting
import bg.taxfiller.work.service.AnswerPorts
import bg.taxfiller.work.service.ApprovalAnswerService
import bg.taxfiller.work.service.ApprovalLinkService
import bg.taxfiller.work.service.ApprovalLinks
import bg.taxfiller.work.service.ApprovalRules
import bg.taxfiller.work.service.BulkService
import bg.taxfiller.work.service.ChecklistService
import bg.taxfiller.work.service.ClientReferences
import bg.taxfiller.work.service.FilerCheck
import bg.taxfiller.work.service.FirmTransactions
import bg.taxfiller.work.service.HoldPorts
import bg.taxfiller.work.service.JobClientWait
import bg.taxfiller.work.service.JobDependants
import bg.taxfiller.work.service.JobDocuments
import bg.taxfiller.work.service.JobFactory
import bg.taxfiller.work.service.JobFactoryPorts
import bg.taxfiller.work.service.JobHolds
import bg.taxfiller.work.service.JobInvoicing
import bg.taxfiller.work.service.JobRules
import bg.taxfiller.work.service.JobSearchFeedRules
import bg.taxfiller.work.service.LinePorts
import bg.taxfiller.work.service.MeetingFeedRules
import bg.taxfiller.work.service.MeetingRules
import bg.taxfiller.work.service.NraLetterRules
import bg.taxfiller.work.service.PortalRequestService
import bg.taxfiller.work.service.RecordAccessService
import bg.taxfiller.work.service.RecordCommandService
import bg.taxfiller.work.service.RecordCore
import bg.taxfiller.work.service.RecordKindCatalogue
import bg.taxfiller.work.service.RecordQueryService
import bg.taxfiller.work.service.RecordRules
import bg.taxfiller.work.service.RecordRulesRegistry
import bg.taxfiller.work.service.RecordStore
import bg.taxfiller.work.service.RecordTransitionService
import bg.taxfiller.work.service.RecordViews
import bg.taxfiller.work.service.RequestItemPorts
import bg.taxfiller.work.service.RequestItemService
import bg.taxfiller.work.service.RequestJobLinks
import bg.taxfiller.work.service.RequestLineService
import bg.taxfiller.work.service.RequestRules
import bg.taxfiller.work.service.RequestWriter
import bg.taxfiller.work.service.ReturnFiledNotice
import bg.taxfiller.work.service.ReturnJobPlanner
import bg.taxfiller.work.service.SlotBookings
import bg.taxfiller.work.service.SlotRules
import bg.taxfiller.work.service.TaskFactory
import bg.taxfiller.work.service.TaskFactoryPorts
import bg.taxfiller.work.service.TaskRules
import bg.taxfiller.work.service.WorkEventObservers
import com.fasterxml.jackson.databind.ObjectMapper
import jakarta.validation.Validator
import org.springframework.beans.factory.ObjectProvider
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.context.annotation.Lazy
import org.springframework.jdbc.core.simple.JdbcClient
import java.time.Clock

/**
 * Wiring of the record types (jobs, tasks, document requests, meetings, slots, NRA letters, client approvals),
 * checklists, bulk actions, the jobs the system makes and the client's answers.
 */
@Configuration
class WorkConfig {
    @Bean
    fun recordKinds(): RecordKinds = RecordKinds.ALL

    @Bean
    fun recordKindCatalogue(kinds: RecordKinds): RecordKindCatalogue = RecordKindCatalogue(kinds)

    @Bean
    fun clientReferences(guard: PermissionGuard): ClientReferences = ClientReferences(guard)

    /** [approvals] is resolved on first use: the approval link is built on the record services, which hold these rules. */
    @Bean
    @Suppress("LongParameterList") // wiring: every collaborator is a bean
    fun jobDependants(
        store: RecordStore,
        checklists: ChecklistStore,
        @Lazy approvals: ApprovalLinks,
        holds: BillingHolds,
        filed: ReturnFiledNotice,
        filers: FilerCheck,
    ): JobDependants = JobDependants(store, checklists, approvals, holds, filed, filers)

    /** The currency of each year's money (CY06), from `taxfiller.work.currency-since`. */
    @Bean
    fun currencyCalendar(props: WorkProperties): CurrencyCalendar = CurrencyCalendar(props.currencySince)

    @Bean
    fun jobRules(
        clients: ClientReferences,
        dependants: JobDependants,
        events: WorkEventRecorder,
        currencies: CurrencyCalendar,
    ): RecordRules = JobSearchFeedRules(JobRules(clients, dependants, events, currencies), events)

    @Bean
    fun billingHolds(jdbc: JdbcClient): BillingHolds = JdbcBillingHolds(jdbc)

    /** "Pause on overdue": billing's overdue, paid and credited events hold and free a client group's new work. */
    @Bean
    fun jobHolds(
        core: RecordCore,
        holds: BillingHolds,
        consumed: ConsumedEvents,
        flags: FeatureFlags,
        projections: ProjectionClock,
    ): JobHolds = JobHolds(core, HoldPorts(holds, consumed, flags, projections))

    @Bean
    fun jobDocuments(
        store: RecordStore,
        json: ObjectMapper,
        clock: Clock,
    ): JobDocuments = JobDocuments(store, json, clock)

    /** [transitions] is resolved on first use: the job's moves are built on the record services, which hold the rules. */
    @Bean
    fun jobClientWait(
        store: RecordStore,
        transitions: ObjectProvider<RecordTransitionService>,
        flags: FeatureFlags,
    ): JobClientWait = JobClientWait(store, { transitions.getObject() }, flags)

    @Bean
    fun requestRules(
        store: RecordStore,
        clients: ClientReferences,
        events: WorkEventRecorder,
        links: RequestJobLinks,
        clock: Clock,
    ): RecordRules = RequestRules(clients, store, events, links, clock)

    @Bean
    fun requestJobLinks(
        documents: JobDocuments,
        waiting: JobClientWait,
    ): RequestJobLinks = RequestJobLinks(documents, waiting)

    @Bean
    fun slotBookings(
        store: RecordStore,
        clock: Clock,
    ): SlotBookings = SlotBookings(store, clock)

    @Bean
    fun meetingRules(
        store: RecordStore,
        clients: ClientReferences,
        slots: SlotBookings,
        events: WorkEventRecorder,
    ): RecordRules = MeetingFeedRules(MeetingRules(clients, store, slots), events)

    @Bean
    fun slotRules(store: RecordStore): RecordRules = SlotRules(store)

    @Bean
    fun nraLetterRules(clients: ClientReferences): RecordRules = NraLetterRules(clients)

    @Bean
    fun approvalRules(
        store: RecordStore,
        clients: ClientReferences,
        events: WorkEventRecorder,
        @Lazy links: ApprovalLinks,
    ): RecordRules = ApprovalRules(clients, store, events, links)

    @Bean
    fun approvalLinks(
        commands: RecordCommandService,
        transitions: RecordTransitionService,
        store: RecordStore,
        json: ObjectMapper,
    ): ApprovalLinks = ApprovalLinkService(commands, transitions, store, json)

    @Bean
    fun requestWriter(core: RecordCore): RequestWriter = RequestWriter(core)

    @Bean
    @Suppress("LongParameterList") // wiring: every collaborator is a bean
    fun requestItemService(
        core: RecordCore,
        writer: RequestWriter,
        portal: PortalDirectory,
        events: WorkEventRecorder,
        consumed: ConsumedEvents,
        flags: FeatureFlags,
    ): RequestItemService = RequestItemService(core, RequestItemPorts(writer, portal, events, consumed, flags))

    /** AF58: a line's state moved by the client or the firm. */
    @Bean
    @Suppress("LongParameterList") // wiring: every collaborator is a bean
    fun requestLineService(
        core: RecordCore,
        writer: RequestWriter,
        portal: PortalDirectory,
        portalView: PortalRequestService,
        items: RequestItemService,
        events: WorkEventRecorder,
        flags: FeatureFlags,
    ): RequestLineService = RequestLineService(core, LinePorts(writer, portal, portalView, items, events, flags))

    @Bean
    fun approvalAnswerService(
        core: RecordCore,
        guard: PermissionGuard,
        portal: PortalDirectory,
        events: WorkEventRecorder,
        transitions: RecordTransitionService,
    ): ApprovalAnswerService = ApprovalAnswerService(core, AnswerPorts(guard, portal, events, transitions))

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
    fun recordViews(members: MemberCalendar): RecordViews = RecordViews(members)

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

    /** Handled events, flags and who a signed proposal is offered to: the notices and the automations. */
    @Bean
    @Suppress("LongParameterList") // wiring: every collaborator is a bean
    fun jobFactoryPorts(
        consumed: ConsumedEvents,
        flags: FeatureFlags,
        json: ObjectMapper,
        observers: WorkEventObservers,
        routing: AbsenceRouting,
        returns: ReturnJobPlanner,
    ): JobFactoryPorts = JobFactoryPorts(consumed, flags, json, observers, routing, returns)

    /** Sends what the system assigns to a member who is away to their cover (AF05). */
    @Bean
    fun absenceRouting(
        absences: AbsenceProjection,
        json: ObjectMapper,
        clock: Clock,
    ): AbsenceRouting = AbsenceRouting(absences, json, clock)

    @Bean
    fun jobFactory(
        core: RecordCore,
        commands: RecordCommandService,
        ports: JobFactoryPorts,
    ): JobFactory = JobFactory(core, commands, ports)

    /** Filed jobs billed by an issued firm invoice become invoiced (`billing.firm_invoice.issued.v1`). */
    @Bean
    fun jobInvoicing(
        core: RecordCore,
        transitions: RecordTransitionService,
        consumed: ConsumedEvents,
        flags: FeatureFlags,
    ): JobInvoicing = JobInvoicing(core, transitions, consumed, flags)

    @Bean
    fun taskFactoryPorts(
        consumed: ConsumedEvents,
        flags: FeatureFlags,
        json: ObjectMapper,
        routing: AbsenceRouting,
    ): TaskFactoryPorts = TaskFactoryPorts(consumed, flags, json, routing)

    /** Tasks other services ask for (`work.create_task`). */
    @Bean
    fun taskFactory(
        core: RecordCore,
        commands: RecordCommandService,
        ports: TaskFactoryPorts,
    ): TaskFactory = TaskFactory(core, commands, ports)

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
