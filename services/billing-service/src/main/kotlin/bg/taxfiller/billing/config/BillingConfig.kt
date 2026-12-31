package bg.taxfiller.billing.config

import bg.taxfiller.billing.client.HttpEngagementFees
import bg.taxfiller.billing.controller.RecordEndpoints
import bg.taxfiller.billing.event.BillingEventRecorder
import bg.taxfiller.billing.mapper.RecordDataValidator
import bg.taxfiller.billing.mapper.RecordDtoMapper
import bg.taxfiller.billing.mapper.RecordRowMapper
import bg.taxfiller.billing.model.ActiveFirmSource
import bg.taxfiller.billing.model.BearerTokenSource
import bg.taxfiller.billing.model.EngagementFees
import bg.taxfiller.billing.model.FeatureFlags
import bg.taxfiller.billing.model.FixedRates
import bg.taxfiller.billing.model.InvoicePolicy
import bg.taxfiller.billing.model.RecordDataShape
import bg.taxfiller.billing.model.RecordKinds
import bg.taxfiller.billing.repository.JdbcInvoiceNumberSeries
import bg.taxfiller.billing.repository.JdbcPortalRepository
import bg.taxfiller.billing.repository.JdbcRecordRepository
import bg.taxfiller.billing.service.BillingSettingsService
import bg.taxfiller.billing.service.ClientReferences
import bg.taxfiller.billing.service.DocumentRules
import bg.taxfiller.billing.service.ExtraWorkBilling
import bg.taxfiller.billing.service.ExtraWorkRules
import bg.taxfiller.billing.service.FirmTransactions
import bg.taxfiller.billing.service.InvoiceConversion
import bg.taxfiller.billing.service.InvoiceIssuedNotice
import bg.taxfiller.billing.service.InvoiceIssuing
import bg.taxfiller.billing.service.InvoiceLines
import bg.taxfiller.billing.service.InvoiceNotes
import bg.taxfiller.billing.service.InvoiceParties
import bg.taxfiller.billing.service.InvoiceParts
import bg.taxfiller.billing.service.InvoiceRules
import bg.taxfiller.billing.service.IssueInputs
import bg.taxfiller.billing.service.LineSources
import bg.taxfiller.billing.service.RecordAccessService
import bg.taxfiller.billing.service.RecordCommandService
import bg.taxfiller.billing.service.RecordCore
import bg.taxfiller.billing.service.RecordKindCatalogue
import bg.taxfiller.billing.service.RecordQueryService
import bg.taxfiller.billing.service.RecordRules
import bg.taxfiller.billing.service.RecordRulesRegistry
import bg.taxfiller.billing.service.RecordStore
import bg.taxfiller.billing.service.RecordTransitionService
import bg.taxfiller.billing.service.RecordViews
import bg.taxfiller.billing.service.TaxEventDates
import bg.taxfiller.billing.service.WorkspaceResourceLoader
import bg.taxfiller.common.CurrencyCalendar
import bg.taxfiller.contracts.practice.PracticeRestClient
import bg.taxfiller.records.ActivityLog
import bg.taxfiller.records.IdempotencyStore
import bg.taxfiller.security.authz.ResourceOwnerLoader
import bg.taxfiller.web.authz.PermissionGuard
import com.fasterxml.jackson.databind.ObjectMapper
import jakarta.validation.Validator
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.web.client.RestClient
import java.math.BigDecimal
import java.time.Clock

/** Wiring of the firm invoicing module: the invoice rules from config, the record services, the rules per type and the loader. */
@Configuration
class BillingConfig {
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
    fun clientReferences(guard: PermissionGuard): ClientReferences = ClientReferences(guard)

    /** `[verify]`: the VAT rates and the default from config; the payment term is a product default. */
    @Bean
    fun invoicePolicy(props: BillingProperties): InvoicePolicy =
        InvoicePolicy(
            props.invoices.vatRates
                .filter { it.isNotBlank() }
                .map { BigDecimal(it.trim()) }
                .toSet(),
            BigDecimal(props.invoices.defaultVatRate.trim()),
            props.invoices.paymentTermDays,
            props.invoices.issueWithinDays,
            props.invoices.taxEventMonthsBefore,
        )

    /** Engagement fees read from practice-service with the caller's token. */
    @Bean
    fun engagementFees(props: BillingProperties): EngagementFees =
        HttpEngagementFees(PracticeRestClient(RestClient.builder().baseUrl(props.practiceUrl.trimEnd('/')).build()))

    @Bean
    fun lineSources(
        store: RecordStore,
        repository: JdbcRecordRepository,
        fees: EngagementFees,
        tokens: BearerTokenSource,
    ): LineSources = LineSources(store.reader, store.rows, repository, fees, tokens)

    @Bean
    fun invoiceLines(
        sources: LineSources,
        policy: InvoicePolicy,
        json: ObjectMapper,
        rates: FixedRates,
    ): InvoiceLines = InvoiceLines(sources, policy, json, rates)

    /** The fixed rates of former currencies (V50), from `taxfiller.billing.fixed-rates`; every one of the calendar needs one. */
    @Bean
    fun fixedRates(props: BillingProperties): FixedRates =
        FixedRates(props.currencySince, props.fixedRates.mapValues { BigDecimal(it.value.trim()) })

    /** What an issued document must hold (V50): the parties, VAT grounds, the tax event date and the currency. */
    @Bean
    fun documentRules(
        json: ObjectMapper,
        policy: InvoicePolicy,
        rates: FixedRates,
        currencies: CurrencyCalendar,
    ): DocumentRules = DocumentRules(InvoiceParties(json), TaxEventDates(policy), InvoiceConversion(rates), currencies)

    /** Credit and debit notes (V50), issued through the same series and rules as invoices. */
    @Bean
    fun invoiceNotes(
        store: RecordStore,
        issuing: InvoiceIssuing,
        json: ObjectMapper,
        clock: Clock,
    ): InvoiceNotes = InvoiceNotes(store, issuing, json, clock)

    @Bean
    fun issueInputs(
        shape: RecordDataShape,
        json: ObjectMapper,
    ): IssueInputs = IssueInputs(shape, json)

    /** Numbers and dates: the firm's number series `[verify]`. */
    @Bean
    fun invoiceIssuing(
        jdbc: JdbcClient,
        settings: BillingSettingsService,
        rules: DocumentRules,
        clock: Clock,
    ): InvoiceIssuing = InvoiceIssuing(JdbcInvoiceNumberSeries(jdbc), settings, rules, clock)

    @Bean
    fun extraWorkBilling(
        store: RecordStore,
        clock: Clock,
    ): ExtraWorkBilling = ExtraWorkBilling(store, clock)

    /** The currency of each year's money (CY06), from `taxfiller.billing.currency-since`. */
    @Bean
    fun currencyCalendar(props: BillingProperties): CurrencyCalendar = CurrencyCalendar(props.currencySince)

    @Bean
    @Suppress("LongParameterList") // wiring: every collaborator is a bean
    fun invoiceRules(
        lines: InvoiceLines,
        clients: ClientReferences,
        issuing: InvoiceIssuing,
        extraWork: ExtraWorkBilling,
        events: BillingEventRecorder,
        issueNotice: InvoiceIssuedNotice,
        notes: InvoiceNotes,
        inputs: IssueInputs,
        settings: BillingSettingsService,
        currencies: CurrencyCalendar,
        clock: Clock,
    ): RecordRules =
        InvoiceRules(
            InvoiceParts(lines, clients, issuing, extraWork, events, issueNotice, notes, inputs, settings),
            currencies,
            clock,
        )

    /** AF61: the notice that a firm invoice was issued, to the client's contacts with `pay`, behind `billing.invoice_notice`. */
    @Bean
    fun invoiceIssuedNotice(
        portal: JdbcPortalRepository,
        events: BillingEventRecorder,
        flags: FeatureFlags,
    ): InvoiceIssuedNotice = InvoiceIssuedNotice(portal, events, flags)

    @Bean
    fun extraWorkRules(
        clients: ClientReferences,
        repository: JdbcRecordRepository,
        currencies: CurrencyCalendar,
    ): RecordRules = ExtraWorkRules(clients, repository, currencies)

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
    fun recordViews(rules: RecordRulesRegistry): RecordViews = RecordViews(rules)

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

    /** The one `ResourceOwnerLoader`: the `/{id}` record in the caller's active firm, or a workspace of the slot routes. */
    @Bean
    fun recordAccess(
        kinds: RecordKinds,
        store: RecordStore,
        transactions: FirmTransactions,
        activeFirm: ActiveFirmSource,
    ): ResourceOwnerLoader = WorkspaceResourceLoader(RecordAccessService(kinds, store.reader, store.rows, transactions, activeFirm))

    @Bean
    fun recordDtoMapper(json: ObjectMapper): RecordDtoMapper = RecordDtoMapper(json)

    @Bean
    fun recordEndpoints(
        queries: RecordQueryService,
        commands: RecordCommandService,
        transitions: RecordTransitionService,
        mapper: RecordDtoMapper,
    ): RecordEndpoints = RecordEndpoints(queries, commands, transitions, mapper)
}
