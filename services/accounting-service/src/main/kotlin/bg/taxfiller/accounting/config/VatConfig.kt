package bg.taxfiller.accounting.config

import bg.taxfiller.accounting.event.AccountingEventRecorder
import bg.taxfiller.accounting.mapper.RecordRowMapper
import bg.taxfiller.accounting.mapper.RequestMapper
import bg.taxfiller.accounting.mapper.TypedPatch
import bg.taxfiller.accounting.mapper.vat.EntryRowMapper
import bg.taxfiller.accounting.mapper.vat.VatDtoMapper
import bg.taxfiller.accounting.model.AccountingMetrics
import bg.taxfiller.accounting.model.EntityDirectory
import bg.taxfiller.accounting.model.profile.ProfileData
import bg.taxfiller.accounting.model.vat.EntryFields
import bg.taxfiller.accounting.model.vat.PeriodFigures
import bg.taxfiller.accounting.model.vat.VatEngine
import bg.taxfiller.accounting.model.vat.VatPeriod
import bg.taxfiller.accounting.repository.profile.ProfileStore
import bg.taxfiller.accounting.repository.vat.EntryStore
import bg.taxfiller.accounting.repository.vat.JdbcEntryRepository
import bg.taxfiller.accounting.repository.vat.JdbcImportRepository
import bg.taxfiller.accounting.repository.vat.JdbcLedgerRepository
import bg.taxfiller.accounting.repository.vat.JdbcPeriodRepository
import bg.taxfiller.accounting.repository.vat.JdbcSnapshotRepository
import bg.taxfiller.accounting.repository.vat.LedgerStore
import bg.taxfiller.accounting.repository.vat.PeriodStore
import bg.taxfiller.accounting.repository.vat.SnapshotStore
import bg.taxfiller.accounting.service.IdempotentCreates
import bg.taxfiller.accounting.service.RecordSupport
import bg.taxfiller.accounting.service.SettingService
import bg.taxfiller.accounting.service.vat.EntryService
import bg.taxfiller.accounting.service.vat.ImportService
import bg.taxfiller.accounting.service.vat.MonthChecks
import bg.taxfiller.accounting.service.vat.MonthViewService
import bg.taxfiller.accounting.service.vat.MoveOutput
import bg.taxfiller.accounting.service.vat.PeriodMoves
import bg.taxfiller.accounting.service.vat.PeriodRows
import bg.taxfiller.accounting.service.vat.PeriodService
import bg.taxfiller.accounting.service.vat.PeriodStores
import bg.taxfiller.accounting.service.vat.PostingService
import bg.taxfiller.accounting.service.vat.ReturnAssembler
import bg.taxfiller.accounting.service.vat.ReturnSources
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcOperations
import org.springframework.jdbc.core.simple.JdbcClient
import java.time.Clock

/** The tables of the VAT months and their mappers. */
@Configuration
class VatStorageConfig {
    @Bean
    fun periodStore(jdbc: JdbcClient): PeriodStore = JdbcPeriodRepository(jdbc)

    @Bean
    fun entryStore(
        jdbc: JdbcClient,
        batch: NamedParameterJdbcOperations,
        json: ObjectMapper,
    ): EntryStore = JdbcEntryRepository(jdbc, batch, EntryRowMapper(json))

    @Bean
    fun ledgerStore(jdbc: JdbcClient): LedgerStore = JdbcLedgerRepository(jdbc)

    @Bean
    fun snapshotStore(
        jdbc: JdbcClient,
        json: ObjectMapper,
    ): SnapshotStore = JdbcSnapshotRepository(jdbc, json)

    @Bean
    fun vatDtoMapper(requests: RequestMapper): VatDtoMapper = VatDtoMapper(requests)
}

/** The VAT months, their ledgers and the calls to tax-engine. */
@Configuration
class VatConfig {
    @Bean
    @Suppress("LongParameterList") // wiring only
    fun periodService(
        periods: PeriodStore,
        profiles: ProfileStore,
        ledgers: LedgerStore,
        profileRows: RecordRowMapper<ProfileData>,
        support: RecordSupport,
        settings: SettingService,
        creates: IdempotentCreates,
        json: ObjectMapper,
    ): PeriodService =
        PeriodService(
            PeriodStores(periods, profiles, ledgers),
            PeriodRows(RecordRowMapper(json, VatPeriod::class.java), profileRows),
            support,
            settings,
            creates,
            TypedPatch(json, PeriodFigures::class.java),
        )

    @Bean
    @Suppress("LongParameterList") // wiring only
    fun entryService(
        store: EntryStore,
        periods: PeriodService,
        support: RecordSupport,
        creates: IdempotentCreates,
        json: ObjectMapper,
        metrics: AccountingMetrics,
    ): EntryService = EntryService(store, periods, support, creates, TypedPatch(json, EntryFields::class.java), metrics)

    @Bean
    fun monthChecks(
        ledgers: LedgerStore,
        periods: PeriodStore,
    ): MonthChecks = MonthChecks(ledgers, periods)

    @Bean
    @Suppress("LongParameterList") // wiring only
    fun returnAssembler(
        periods: PeriodStore,
        profiles: ProfileStore,
        entries: EntryStore,
        ledgers: LedgerStore,
        snapshots: SnapshotStore,
        profileRows: RecordRowMapper<ProfileData>,
        entities: EntityDirectory,
        clock: Clock,
    ): ReturnAssembler = ReturnAssembler(ReturnSources(periods, profiles, entries, ledgers, snapshots), profileRows, entities, clock)

    @Bean
    fun moveOutput(
        snapshots: SnapshotStore,
        ledgers: LedgerStore,
        events: AccountingEventRecorder,
        metrics: AccountingMetrics,
    ): MoveOutput = MoveOutput(snapshots, ledgers, events, metrics)

    @Bean
    @Suppress("LongParameterList") // wiring only
    fun periodMoves(
        periods: PeriodService,
        support: RecordSupport,
        assembler: ReturnAssembler,
        checks: MonthChecks,
        engine: VatEngine,
        output: MoveOutput,
    ): PeriodMoves = PeriodMoves(periods, support, assembler, checks, engine, output)

    @Bean
    @Suppress("LongParameterList") // wiring only
    fun monthViewService(
        periods: PeriodService,
        support: RecordSupport,
        assembler: ReturnAssembler,
        checks: MonthChecks,
        engine: VatEngine,
        snapshots: SnapshotStore,
    ): MonthViewService = MonthViewService(periods, support, assembler, checks, engine, snapshots)

    @Bean
    fun postingService(
        periods: PeriodService,
        entries: EntryService,
        engine: VatEngine,
        support: RecordSupport,
        creates: IdempotentCreates,
    ): PostingService = PostingService(periods, entries, engine, support, creates)

    @Bean
    @Suppress("LongParameterList") // wiring only
    fun importService(
        jdbc: JdbcClient,
        json: ObjectMapper,
        ledgers: LedgerStore,
        periods: PeriodService,
        entries: EntryService,
        engine: VatEngine,
        support: RecordSupport,
    ): ImportService = ImportService(JdbcImportRepository(jdbc, json), ledgers, periods, entries, engine, support)
}
