package bg.taxfiller.billing.config

import bg.taxfiller.billing.event.OutboxPlanEventRecorder
import bg.taxfiller.billing.event.PlanEventRecorder
import bg.taxfiller.billing.mapper.PlanPurchaseDtoMapper
import bg.taxfiller.billing.model.FeatureFlags
import bg.taxfiller.billing.model.PlanOffer
import bg.taxfiller.billing.model.PlanPurchaseStore
import bg.taxfiller.billing.model.PlanTerms
import bg.taxfiller.billing.model.WithdrawalTerms
import bg.taxfiller.billing.repository.JdbcPlanPurchaseRepository
import bg.taxfiller.billing.service.FirmTransactions
import bg.taxfiller.billing.service.PlanPurchaseRules
import bg.taxfiller.billing.service.PlanPurchaseService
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
import org.springframework.web.servlet.config.annotation.InterceptorRegistry
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer
import java.math.BigDecimal
import java.time.Clock
import java.time.ZoneId

/**
 * `billing.withdrawal` off for the caller's account: the plan routes answer 404. The targeting key is the account
 * (token `sub`): a person's plans belong to no firm, so `firm.billing` does not apply to them.
 */
class PlanWithdrawalFlagGate(
    private val flags: FeatureFlags,
) : HandlerInterceptor {
    override fun preHandle(
        request: HttpServletRequest,
        response: HttpServletResponse,
        handler: Any,
    ): Boolean {
        val principal = request.getAttribute(BearerAuthFilter.PRINCIPAL) as? Principal
        if (!flags.enabled(FeatureFlags.WITHDRAWAL, principal?.subject, emptySet())) throw NotFoundException()
        return true
    }
}

/** Wiring of a person's paid plans and the right of withdrawal (V14): the terms from config, the store, events and the gate. */
@Configuration
class PlanPurchaseConfig {
    /** The plans on offer and the withdrawal rules (`[verify]`), from `taxfiller.billing.plans`. */
    @Bean
    fun planTerms(props: BillingProperties): PlanTerms {
        val withdrawal = props.plans.withdrawal
        return PlanTerms(
            props.plans.catalogue.mapValues { (_, plan) -> PlanOffer(BigDecimal(plan.price.trim()), plan.termDays) },
            WithdrawalTerms(
                withdrawal.periodDays,
                ZoneId.of(withdrawal.zone),
                versions(withdrawal.requestVersions),
                versions(withdrawal.acknowledgementVersions),
                versions(withdrawal.statementVersions),
            ),
        )
    }

    @Bean
    fun planPurchaseStore(jdbc: JdbcClient): PlanPurchaseStore = JdbcPlanPurchaseRepository(jdbc)

    @Bean
    fun planEventRecorder(
        outbox: OutboxStore,
        json: ObjectMapper,
        clock: Clock,
    ): PlanEventRecorder = OutboxPlanEventRecorder(outbox, json, clock)

    @Bean
    fun planPurchaseService(
        store: PlanPurchaseStore,
        events: PlanEventRecorder,
        transactions: FirmTransactions,
        rules: PlanPurchaseRules,
    ): PlanPurchaseService = PlanPurchaseService(store, events, transactions, rules)

    @Bean
    fun planPurchaseRules(
        terms: PlanTerms,
        currencies: CurrencyCalendar,
        clock: Clock,
    ): PlanPurchaseRules = PlanPurchaseRules(terms, currencies, clock)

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
        /** The plan routes: behind `billing.withdrawal`, not `firm.billing` (FlagConfig leaves them out of that gate). */
        const val ROUTES = "/v1/plan-purchases/**"
    }
}
