package bg.taxfiller.work.config

import bg.taxfiller.contracts.taxengine.TaxEngineRestClient
import bg.taxfiller.messaging.OutboxStore
import bg.taxfiller.security.Scopes
import bg.taxfiller.web.authz.PermissionGuard
import bg.taxfiller.work.client.TaxEngineDeadlineSource
import bg.taxfiller.work.event.WorkEventRecorder
import bg.taxfiller.work.model.DeadlineSource
import bg.taxfiller.work.model.FeatureFlags
import bg.taxfiller.work.repository.AutomationStore
import bg.taxfiller.work.repository.DeadlineDecisionStore
import bg.taxfiller.work.repository.JdbcDeadlineDecisionStore
import bg.taxfiller.work.repository.PlanningReader
import bg.taxfiller.work.repository.PortalDirectory
import bg.taxfiller.work.repository.TimesheetStore
import bg.taxfiller.work.service.AutomationEngine
import bg.taxfiller.work.service.AutomationPorts
import bg.taxfiller.work.service.AutomationRules
import bg.taxfiller.work.service.BudgetAlerts
import bg.taxfiller.work.service.CapacityService
import bg.taxfiller.work.service.CapacityStores
import bg.taxfiller.work.service.ClientReferences
import bg.taxfiller.work.service.DeadlineGenerator
import bg.taxfiller.work.service.DeadlineGeneratorPorts
import bg.taxfiller.work.service.DeadlineRiskView
import bg.taxfiller.work.service.DeadlineRules
import bg.taxfiller.work.service.FirmPermissions
import bg.taxfiller.work.service.FirmTransactions
import bg.taxfiller.work.service.JobTime
import bg.taxfiller.work.service.RecordCommandService
import bg.taxfiller.work.service.RecordCore
import bg.taxfiller.work.service.RecordQueryService
import bg.taxfiller.work.service.RecordRules
import bg.taxfiller.work.service.RecordStore
import bg.taxfiller.work.service.RecordTransitionService
import bg.taxfiller.work.service.TimeEntryHooks
import bg.taxfiller.work.service.TimeEntryPorts
import bg.taxfiller.work.service.TimeEntryRules
import bg.taxfiller.work.service.TimesheetBook
import bg.taxfiller.work.service.TimesheetPorts
import bg.taxfiller.work.service.TimesheetRules
import bg.taxfiller.work.service.TimesheetService
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.web.client.RestClient
import java.time.Clock

/** Wiring of slice C: time entries and timesheets, capacity, deadlines (and their source in tax-engine), automations. */
@Configuration
class PlanningConfig {
    @Bean
    fun firmPermissions(guard: PermissionGuard): FirmPermissions = FirmPermissions(guard)

    @Bean
    fun timesheetBook(
        store: RecordStore,
        timesheets: TimesheetStore,
        json: ObjectMapper,
        clock: Clock,
    ): TimesheetBook = TimesheetBook(store, timesheets, json, clock)

    @Bean
    fun jobTime(
        store: RecordStore,
        planning: PlanningReader,
        clock: Clock,
        alerts: BudgetAlerts,
    ): JobTime = JobTime(store, planning, clock, alerts)

    @Bean
    fun timeEntryPorts(
        permissions: FirmPermissions,
        store: RecordStore,
        book: TimesheetBook,
        jobTime: JobTime,
        events: WorkEventRecorder,
    ): TimeEntryPorts = TimeEntryPorts(permissions, store, book, jobTime, events)

    @Bean
    fun timeEntryRules(
        clients: ClientReferences,
        ports: TimeEntryPorts,
        hooks: TimeEntryHooks,
    ): RecordRules = TimeEntryRules(clients, ports, hooks)

    @Bean
    fun timesheetRules(
        store: RecordStore,
        planning: PlanningReader,
        events: WorkEventRecorder,
        clock: Clock,
    ): RecordRules = TimesheetRules(store, planning, events, clock)

    @Bean
    fun deadlineRules(
        clients: ClientReferences,
        store: RecordStore,
    ): DeadlineRules = DeadlineRules(clients, store)

    @Bean
    fun automationRules(): RecordRules = AutomationRules()

    @Bean
    fun timesheetPorts(
        book: TimesheetBook,
        planning: PlanningReader,
        permissions: FirmPermissions,
        transitions: RecordTransitionService,
        queries: RecordQueryService,
    ): TimesheetPorts = TimesheetPorts(book, planning, permissions, transitions, queries)

    @Bean
    fun timesheetService(
        core: RecordCore,
        ports: TimesheetPorts,
    ): TimesheetService = TimesheetService(core, ports)

    @Bean
    fun capacityService(
        transactions: FirmTransactions,
        stores: CapacityStores,
        planning: PlanningReader,
        store: RecordStore,
        props: WorkProperties,
    ): CapacityService = CapacityService(transactions, stores, planning, store, props.capacity.hoursPerDay)

    /**
     * tax-engine's rule packs (`GET /v1/{country}/{year}/deadlines`); tests replace it with a fake. Without a person's
     * token (AF59: a personal return job made from an event) it asks with work-service's own client (scope
     * `deadlines:read`), when a secret is configured.
     */
    @Bean
    fun deadlineSource(
        props: WorkProperties,
        clock: Clock,
    ): DeadlineSource =
        TaxEngineDeadlineSource(
            TaxEngineRestClient(RestClient.builder().baseUrl(props.engineUrl).build()),
            props.country,
            ServiceClients.tokens(props.serviceClient, Scopes.DEADLINES_READ, clock),
        )

    @Bean
    @Suppress("LongParameterList") // wiring: every collaborator is a bean
    fun deadlineGeneratorPorts(
        source: DeadlineSource,
        planning: PlanningReader,
        rules: DeadlineRules,
        flags: FeatureFlags,
        json: ObjectMapper,
        decisions: DeadlineDecisionStore,
    ): DeadlineGeneratorPorts = DeadlineGeneratorPorts(source, planning, rules, flags, json, decisions)

    @Bean
    fun deadlineDecisionStore(jdbc: JdbcClient): DeadlineDecisionStore = JdbcDeadlineDecisionStore(jdbc)

    @Bean
    fun deadlineGenerator(
        core: RecordCore,
        commands: RecordCommandService,
        ports: DeadlineGeneratorPorts,
    ): DeadlineGenerator = DeadlineGenerator(core, commands, ports)

    @Bean
    fun deadlineRiskView(
        flags: FeatureFlags,
        clock: Clock,
    ): DeadlineRiskView = DeadlineRiskView(flags, clock)

    @Bean
    fun automationPorts(
        automations: AutomationStore,
        store: RecordStore,
        portal: PortalDirectory,
        outbox: OutboxStore,
        transactions: FirmTransactions,
    ): AutomationPorts = AutomationPorts(automations, store, portal, outbox, transactions)

    @Bean
    fun automationEngine(
        ports: AutomationPorts,
        json: ObjectMapper,
        clock: Clock,
    ): AutomationEngine = AutomationEngine(ports, json, clock)
}
