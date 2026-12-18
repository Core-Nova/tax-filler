package bg.taxfiller.insights.config

import bg.taxfiller.contracts.billing.BillingRestClient
import bg.taxfiller.contracts.work.WorkRestClient
import bg.taxfiller.insights.client.HttpBillingTotals
import bg.taxfiller.insights.client.HttpTimeValues
import bg.taxfiller.insights.mapper.ReportCsvWriter
import bg.taxfiller.insights.mapper.ReportDtoMapper
import bg.taxfiller.insights.mapper.TodayDtoMapper
import bg.taxfiller.insights.model.BearerTokenSource
import bg.taxfiller.insights.model.BillingTotals
import bg.taxfiller.insights.model.FeatureFlags
import bg.taxfiller.insights.model.TimeValues
import bg.taxfiller.insights.model.TodaySettings
import bg.taxfiller.insights.repository.FactRepository
import bg.taxfiller.insights.repository.JdbcFactRepository
import bg.taxfiller.insights.repository.JdbcReportRepository
import bg.taxfiller.insights.repository.JdbcSearchRepository
import bg.taxfiller.insights.repository.JdbcTodayRepository
import bg.taxfiller.insights.repository.ReportRepository
import bg.taxfiller.insights.repository.SearchRepository
import bg.taxfiller.insights.repository.TodayRepository
import bg.taxfiller.insights.service.FactProjectionService
import bg.taxfiller.insights.service.FirmPermissions
import bg.taxfiller.insights.service.FirmTransactions
import bg.taxfiller.insights.service.MoneyReports
import bg.taxfiller.insights.service.PlannerService
import bg.taxfiller.insights.service.ReportBuilder
import bg.taxfiller.insights.service.ReportService
import bg.taxfiller.insights.service.ReportSettings
import bg.taxfiller.insights.service.SearchService
import bg.taxfiller.insights.service.TodayService
import bg.taxfiller.web.authz.PermissionGuard
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.simple.JdbcClient
import java.math.BigDecimal
import java.time.Clock
import java.time.Duration
import java.time.ZoneId

/** Wiring of the read models: the repositories, the projection the listeners write through and the Today service. */
@Configuration
class InsightsConfig {
    @Bean
    fun factRepository(jdbc: JdbcClient): FactRepository = JdbcFactRepository(jdbc)

    @Bean
    fun todayRepository(jdbc: JdbcClient): TodayRepository = JdbcTodayRepository(jdbc)

    @Bean
    fun factProjectionService(
        facts: FactRepository,
        transactions: FirmTransactions,
    ): FactProjectionService = FactProjectionService(facts, transactions)

    @Bean
    fun todaySettings(props: InsightsProperties): TodaySettings =
        TodaySettings(
            ZoneId.of(props.today.zone),
            props.today.atRiskDays,
            props.today.expiringDays,
            BigDecimal(props.today.targetHours.trim()),
        )

    @Bean
    fun firmPermissions(
        guard: PermissionGuard,
        flags: FeatureFlags,
    ): FirmPermissions = FirmPermissions(guard, flags)

    @Bean
    fun todayService(
        reader: TodayRepository,
        transactions: FirmTransactions,
        permissions: FirmPermissions,
        settings: TodaySettings,
        clock: Clock,
    ): TodayService = TodayService(reader, transactions, permissions, settings, clock)

    @Bean
    fun todayDtoMapper(): TodayDtoMapper = TodayDtoMapper()

    @Bean
    fun reportRepository(jdbc: JdbcClient): ReportRepository = JdbcReportRepository(jdbc)

    @Bean
    fun searchRepository(jdbc: JdbcClient): SearchRepository = JdbcSearchRepository(jdbc)

    @Bean
    fun reportSettings(props: InsightsProperties): ReportSettings =
        ReportSettings(ZoneId.of(props.today.zone), BigDecimal(props.reports.hoursPerDay.trim()))

    @Bean
    fun reportBuilder(
        reports: ReportRepository,
        settings: ReportSettings,
    ): ReportBuilder = ReportBuilder(reports, settings.hoursPerDay)

    /** Invoice totals read from billing-service with the caller's token (the aging and revenue reports). */
    @Bean
    fun billingTotals(props: InsightsProperties): BillingTotals =
        HttpBillingTotals(BillingRestClient(timedRestClient(props.billing.url, Duration.ofMillis(props.billing.timeoutMs))))

    @Bean
    fun moneyReports(
        reports: ReportRepository,
        transactions: FirmTransactions,
        billing: BillingTotals,
        tokens: BearerTokenSource,
        timeValues: TimeValues,
    ): MoneyReports = MoneyReports(reports, transactions, billing, tokens, timeValues)

    /** The value of logged time read from work-service with the caller's token (AF24, profitability). */
    @Bean
    fun timeValues(props: InsightsProperties): TimeValues =
        HttpTimeValues(WorkRestClient(timedRestClient(props.work.url, Duration.ofMillis(props.work.timeoutMs))))

    @Bean
    fun reportService(
        reports: ReportRepository,
        ports: ReportPorts,
        builder: ReportBuilder,
        money: MoneyReports,
    ): ReportService = ReportService(reports, ports.transactions, ports.permissions, builder, money, ports.settings, ports.clock)

    @Bean
    fun plannerService(
        reports: ReportRepository,
        ports: ReportPorts,
        builder: ReportBuilder,
    ): PlannerService = PlannerService(reports, ports.transactions, ports.permissions, builder, ports.settings, ports.clock)

    @Bean
    fun reportPorts(
        transactions: FirmTransactions,
        permissions: FirmPermissions,
        settings: ReportSettings,
        clock: Clock,
    ): ReportPorts = ReportPorts(transactions, permissions, settings, clock)

    @Bean
    fun searchService(
        index: SearchRepository,
        transactions: FirmTransactions,
        permissions: FirmPermissions,
    ): SearchService = SearchService(index, transactions, permissions)

    @Bean
    fun reportDtoMapper(): ReportDtoMapper = ReportDtoMapper()

    @Bean
    fun reportCsvWriter(json: ObjectMapper): ReportCsvWriter = ReportCsvWriter(json)
}

/** What the report and planner services share: firm transactions, permissions, settings and the clock. */
data class ReportPorts(
    val transactions: FirmTransactions,
    val permissions: FirmPermissions,
    val settings: ReportSettings,
    val clock: Clock,
)
