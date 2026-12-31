package bg.taxfiller.billing.config

import bg.taxfiller.billing.client.ProviderRefundProvider
import bg.taxfiller.billing.event.AccountEventsListener
import bg.taxfiller.billing.event.OutboxPlanEventRecorder
import bg.taxfiller.billing.event.PlanEventRecorder
import bg.taxfiller.billing.mapper.PlanPurchaseDtoMapper
import bg.taxfiller.billing.model.FeatureFlags
import bg.taxfiller.billing.model.PaymentProviders
import bg.taxfiller.billing.model.PlanCatalogue
import bg.taxfiller.billing.model.PlanCheckoutStore
import bg.taxfiller.billing.model.PlanPaymentSettings
import bg.taxfiller.billing.model.PlanPurchaseStore
import bg.taxfiller.billing.model.PlanTerms
import bg.taxfiller.billing.model.RefundProvider
import bg.taxfiller.billing.model.WithdrawalTerms
import bg.taxfiller.billing.repository.JdbcPaymentRepository
import bg.taxfiller.billing.repository.JdbcPlanCheckoutRepository
import bg.taxfiller.billing.repository.JdbcPlanClosingRepository
import bg.taxfiller.billing.repository.JdbcPlanPurchaseRepository
import bg.taxfiller.billing.service.ConfiguredPlanCatalogue
import bg.taxfiller.billing.service.FirmTransactions
import bg.taxfiller.billing.service.PlanConfirmationWriter
import bg.taxfiller.billing.service.PlanConfirmations
import bg.taxfiller.billing.service.PlanEndingService
import bg.taxfiller.billing.service.PlanErasureService
import bg.taxfiller.billing.service.PlanPaymentParts
import bg.taxfiller.billing.service.PlanPaymentService
import bg.taxfiller.billing.service.PlanPurchaseRules
import bg.taxfiller.billing.service.PlanPurchaseService
import bg.taxfiller.billing.service.PlanRefundOrders
import bg.taxfiller.billing.service.PlanRefundQueryService
import bg.taxfiller.billing.service.PlanRefundService
import bg.taxfiller.common.CurrencyCalendar
import bg.taxfiller.messaging.OutboxStore
import bg.taxfiller.security.Principal
import bg.taxfiller.web.BearerAuthFilter
import bg.taxfiller.web.NotFoundException
import com.fasterxml.jackson.databind.ObjectMapper
import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.core.Ordered
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.web.servlet.HandlerInterceptor
import org.springframework.web.servlet.HandlerMapping
import org.springframework.web.servlet.config.annotation.InterceptorRegistry
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer
import java.time.Clock
import java.time.Duration
import java.time.ZoneId

/**
 * `billing.withdrawal` off for the account: the plan routes answer 404. The targeting key is the account: the
 * `accountId` in the path on the service-call and staff routes (V37), else the token `sub` (on the staff list of
 * waiting refunds, V40, which names no account, that is the staff member). A person's plans belong to
 * no firm, so `firm.billing` does not apply to them.
 */
class PlanWithdrawalFlagGate(
    private val flags: FeatureFlags,
) : HandlerInterceptor {
    override fun preHandle(
        request: HttpServletRequest,
        response: HttpServletResponse,
        handler: Any,
    ): Boolean {
        if (!flags.enabled(FeatureFlags.WITHDRAWAL, account(request), emptySet())) throw NotFoundException()
        return true
    }

    /** The account the request is about: the path's `accountId` (service and staff routes), else the caller's `sub`. */
    private fun account(request: HttpServletRequest): String? {
        val variables = request.getAttribute(HandlerMapping.URI_TEMPLATE_VARIABLES_ATTRIBUTE) as? Map<*, *>
        val inPath = variables?.get("accountId") as? String
        return inPath ?: (request.getAttribute(BearerAuthFilter.PRINCIPAL) as? Principal)?.subject
    }
}

/**
 * Wiring of a person's paid plans and the right of withdrawal (V14, V31): the terms and the catalogue from config, the
 * store, events, the refund provider and the gate.
 */
@Configuration
class PlanPurchaseConfig {
    /** The withdrawal rules (`[verify]`), from `taxfiller.billing.plans.withdrawal`. */
    @Bean
    fun planTerms(props: BillingProperties): PlanTerms {
        val withdrawal = props.plans.withdrawal
        return PlanTerms(
            WithdrawalTerms(
                withdrawal.periodDays,
                ZoneId.of(withdrawal.zone),
                versions(withdrawal.requestVersions),
                versions(withdrawal.acknowledgementVersions),
                versions(withdrawal.statementVersions),
            ),
        )
    }

    /** The plans on offer (V31), checked at start-up; offered in the years of their currency, counted in the terms' zone. */
    @Bean
    fun planCatalogue(
        props: BillingProperties,
        currencies: CurrencyCalendar,
        terms: PlanTerms,
    ): PlanCatalogue {
        val offers = PlanCatalogueLoader.offers(props.plans.catalogue, props.currencySince.values.toSet())
        val trader = PlanCatalogueLoader.trader(props.plans.trader, needed = offers.isNotEmpty())
        return ConfiguredPlanCatalogue(offers, currencies, terms.withdrawal.zone, trader)
    }

    /** V42: the confirmation of a contract, from the packaged texts; stored with the purchase. */
    @Bean
    fun planConfirmationWriter(
        props: BillingProperties,
        terms: PlanTerms,
        catalogue: PlanCatalogue,
    ): PlanConfirmationWriter {
        val texts = PlanConfirmationTexts.load(terms.withdrawal, needed = props.plans.catalogue.isNotEmpty())
        return PlanConfirmationWriter(texts, catalogue.trader, terms.withdrawal.zone)
    }

    @Bean
    fun planClosingRepository(jdbc: JdbcClient): JdbcPlanClosingRepository = JdbcPlanClosingRepository(jdbc)

    @Bean
    fun planConfirmations(
        repository: JdbcPlanClosingRepository,
        writer: PlanConfirmationWriter,
        transactions: FirmTransactions,
    ): PlanConfirmations = PlanConfirmations(repository, repository, writer, transactions)

    @Bean
    fun planRefundOrders(refunds: RefundProvider): PlanRefundOrders = PlanRefundOrders(refunds)

    /** V42: ending a contract apart from a withdrawal, and what a person sees before deleting the account. */
    @Bean
    fun planEndingService(
        store: PlanPurchaseStore,
        events: PlanEventRecorder,
        transactions: FirmTransactions,
        rules: PlanPurchaseRules,
        orders: PlanRefundOrders,
    ): PlanEndingService = PlanEndingService(store, events, transactions, rules, orders)

    /** V42: the plans of a deleted account; not behind `billing.withdrawal`. */
    @Bean
    fun planErasureService(
        store: PlanPurchaseStore,
        repository: JdbcPlanClosingRepository,
        events: PlanEventRecorder,
        transactions: FirmTransactions,
        ending: PlanEndingService,
    ): PlanErasureService = PlanErasureService(store, repository, events, transactions, ending)

    @Bean
    fun accountEventsListener(
        erasure: PlanErasureService,
        json: ObjectMapper,
    ): AccountEventsListener = AccountEventsListener(erasure, json)

    /**
     * V31: a purchase paid through a provider is refunded through it; anything else is recorded as owed and paid back
     * by hand (the manual adapter inside).
     */
    @Bean
    fun refundProvider(
        providers: PaymentProviders,
        clock: Clock,
    ): RefundProvider = ProviderRefundProvider(providers, clock)

    @Bean
    fun planCheckoutStore(jdbc: JdbcClient): PlanCheckoutStore = JdbcPlanCheckoutRepository(jdbc)

    /** V31: how plan payments are taken: the provider (none configured: no payment is taken), the return address, reuse. */
    @Bean
    fun planPaymentSettings(props: BillingProperties): PlanPaymentSettings =
        PlanPaymentSettings(
            props.plans.paymentProvider
                .trim()
                .ifEmpty { null },
            props.plans.returnUrl,
            Duration.ofMinutes(props.payments.checkoutReuseMinutes),
        )

    @Bean
    fun planPaymentParts(
        checkouts: PlanCheckoutStore,
        providers: PaymentProviders,
        payments: JdbcPaymentRepository,
        refunds: RefundProvider,
        flags: FeatureFlags,
    ): PlanPaymentParts = PlanPaymentParts(checkouts, providers, payments, refunds, flags)

    @Bean
    fun planPaymentService(
        store: PlanPurchaseStore,
        transactions: FirmTransactions,
        parts: PlanPaymentParts,
        settings: PlanPaymentSettings,
        clock: Clock,
    ): PlanPaymentService = PlanPaymentService(store, transactions, parts, settings, clock)

    @Bean
    fun planPurchaseStore(jdbc: JdbcClient): PlanPurchaseStore = JdbcPlanPurchaseRepository(jdbc)

    @Bean
    fun planEventRecorder(
        outbox: OutboxStore,
        json: ObjectMapper,
        clock: Clock,
    ): PlanEventRecorder = OutboxPlanEventRecorder(outbox, json, clock)

    @Bean
    @Suppress("LongParameterList") // wiring: every collaborator is a bean
    fun planPurchaseService(
        store: PlanPurchaseStore,
        events: PlanEventRecorder,
        transactions: FirmTransactions,
        rules: PlanPurchaseRules,
        orders: PlanRefundOrders,
        confirmations: PlanConfirmations,
    ): PlanPurchaseService = PlanPurchaseService(store, events, transactions, rules, orders, confirmations)

    @Bean
    fun planRefundService(
        store: PlanPurchaseStore,
        transactions: FirmTransactions,
        rules: PlanPurchaseRules,
        erasure: PlanErasureService,
    ): PlanRefundService = PlanRefundService(store, transactions, rules, erasure)

    /** What staff read before recording a refund paid (V40): one account's purchases, every account's waiting refunds. */
    @Bean
    fun planRefundQueryService(
        store: PlanPurchaseStore,
        transactions: FirmTransactions,
    ): PlanRefundQueryService = PlanRefundQueryService(store, transactions)

    @Bean
    fun planPurchaseRules(
        terms: PlanTerms,
        catalogue: PlanCatalogue,
        clock: Clock,
        payments: PlanPaymentSettings,
    ): PlanPurchaseRules = PlanPurchaseRules(terms, catalogue, clock, payments.provider)

    @Bean
    fun planPurchaseDtoMapper(): PlanPurchaseDtoMapper = PlanPurchaseDtoMapper()

    @Bean
    fun planWithdrawalFlagGate(flags: FeatureFlags): WebMvcConfigurer =
        object : WebMvcConfigurer {
            override fun addInterceptors(registry: InterceptorRegistry) {
                registry
                    .addInterceptor(PlanWithdrawalFlagGate(flags))
                    .addPathPatterns(ROUTES)
                    .order(Ordered.HIGHEST_PRECEDENCE)
            }
        }

    private fun versions(list: List<String>): Set<String> = list.map { it.trim() }.filter { it.isNotEmpty() }.toSet()

    companion object {
        /**
         * The plan routes (the purchases, V14, the catalogue, V31, the service-call and staff routes on one account's
         * purchases, V37 and V40, and the staff list of waiting refunds, V40): behind `billing.withdrawal`, not
         * `firm.billing` (FlagConfig leaves them out of that gate).
         */
        val ROUTES =
            listOf(
                "/v1/plan-purchases/**",
                "/v1/plans",
                "/v1/plans/**",
                "/v1/internal/accounts/*/plan-purchases/**",
                "/v1/admin/accounts/*/plan-purchases/**",
                "/v1/admin/plan-refunds",
            )
    }
}
