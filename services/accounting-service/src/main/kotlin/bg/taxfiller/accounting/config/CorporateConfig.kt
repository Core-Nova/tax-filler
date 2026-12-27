package bg.taxfiller.accounting.config

import bg.taxfiller.accounting.mapper.RecordRowMapper
import bg.taxfiller.accounting.mapper.RequestMapper
import bg.taxfiller.accounting.mapper.TypedPatch
import bg.taxfiller.accounting.mapper.corporate.CorporateDtoMapper
import bg.taxfiller.accounting.model.AccountingMetrics
import bg.taxfiller.accounting.model.corporate.CorporateEngine
import bg.taxfiller.accounting.model.corporate.CorporateInputs
import bg.taxfiller.accounting.model.corporate.CorporateYear
import bg.taxfiller.accounting.repository.corporate.CorporateSnapshotStore
import bg.taxfiller.accounting.repository.corporate.CorporateYearStore
import bg.taxfiller.accounting.repository.corporate.JdbcCorporateResultRepository
import bg.taxfiller.accounting.repository.corporate.JdbcCorporateSnapshotRepository
import bg.taxfiller.accounting.repository.corporate.JdbcCorporateYearRepository
import bg.taxfiller.accounting.repository.profile.ProfileStore
import bg.taxfiller.accounting.service.IdempotentCreates
import bg.taxfiller.accounting.service.RecordSupport
import bg.taxfiller.accounting.service.SettingService
import bg.taxfiller.accounting.service.corporate.CorporateCarry
import bg.taxfiller.accounting.service.corporate.CorporateOutput
import bg.taxfiller.accounting.service.corporate.CorporateResults
import bg.taxfiller.accounting.service.corporate.CorporateSources
import bg.taxfiller.accounting.service.corporate.CorporateYearMoves
import bg.taxfiller.accounting.service.corporate.CorporateYearReads
import bg.taxfiller.accounting.service.corporate.CorporateYearService
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.simple.JdbcClient

/** The yearly company tax of client entities (TX13). */
@Configuration
class CorporateConfig {
    @Bean
    fun corporateYears(jdbc: JdbcClient): CorporateYearStore = JdbcCorporateYearRepository(jdbc)

    @Bean
    fun corporateSnapshots(
        jdbc: JdbcClient,
        json: ObjectMapper,
    ): CorporateSnapshotStore = JdbcCorporateSnapshotRepository(jdbc, json)

    @Bean
    fun corporateResults(
        jdbc: JdbcClient,
        snapshots: CorporateSnapshotStore,
        json: ObjectMapper,
    ): CorporateResults = CorporateResults(JdbcCorporateResultRepository(jdbc, json), snapshots, json)

    @Bean
    fun corporateCarry(
        years: CorporateYearStore,
        snapshots: CorporateSnapshotStore,
        support: RecordSupport,
        json: ObjectMapper,
    ): CorporateCarry = CorporateCarry(years, snapshots, RecordRowMapper(json, CorporateYear::class.java), support)

    @Bean
    fun corporateSources(
        years: CorporateYearStore,
        profiles: ProfileStore,
        carry: CorporateCarry,
        json: ObjectMapper,
    ): CorporateSources = CorporateSources(years, RecordRowMapper(json, CorporateYear::class.java), profiles, carry)

    @Bean
    fun corporateYearService(
        sources: CorporateSources,
        support: RecordSupport,
        settings: SettingService,
        creates: IdempotentCreates,
        json: ObjectMapper,
    ): CorporateYearService = CorporateYearService(sources, support, settings, creates, TypedPatch(json, CorporateInputs::class.java))

    @Bean
    @Suppress("LongParameterList") // wiring only
    fun corporateYearMoves(
        years: CorporateYearService,
        support: RecordSupport,
        engine: CorporateEngine,
        results: CorporateResults,
        carry: CorporateCarry,
        metrics: AccountingMetrics,
    ): CorporateYearMoves = CorporateYearMoves(years, support, engine, CorporateOutput(results, carry, metrics))

    @Bean
    fun corporateYearReads(
        years: CorporateYearService,
        support: RecordSupport,
        results: CorporateResults,
        carry: CorporateCarry,
    ): CorporateYearReads = CorporateYearReads(years, support, results, carry)

    @Bean
    fun corporateDtoMapper(requests: RequestMapper): CorporateDtoMapper = CorporateDtoMapper(requests)
}
