package bg.taxfiller.insights.config

import bg.taxfiller.insights.mapper.TodayDtoMapper
import bg.taxfiller.insights.model.TodaySettings
import bg.taxfiller.insights.repository.FactRepository
import bg.taxfiller.insights.repository.JdbcFactRepository
import bg.taxfiller.insights.repository.JdbcTodayRepository
import bg.taxfiller.insights.repository.TodayRepository
import bg.taxfiller.insights.service.FactProjectionService
import bg.taxfiller.insights.service.FirmPermissions
import bg.taxfiller.insights.service.FirmTransactions
import bg.taxfiller.insights.service.TodayService
import bg.taxfiller.web.authz.PermissionGuard
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.simple.JdbcClient
import java.math.BigDecimal
import java.time.Clock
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
    fun firmPermissions(guard: PermissionGuard): FirmPermissions = FirmPermissions(guard)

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
}
