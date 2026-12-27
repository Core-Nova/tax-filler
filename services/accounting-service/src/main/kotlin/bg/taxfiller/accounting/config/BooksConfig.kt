package bg.taxfiller.accounting.config

import bg.taxfiller.accounting.client.RecordedAssetTaxRules
import bg.taxfiller.accounting.mapper.RecordRowMapper
import bg.taxfiller.accounting.mapper.RequestMapper
import bg.taxfiller.accounting.mapper.TypedPatch
import bg.taxfiller.accounting.mapper.books.BankDtoMapper
import bg.taxfiller.accounting.mapper.books.BookDtoMapper
import bg.taxfiller.accounting.mapper.books.BookReadMapper
import bg.taxfiller.accounting.model.AccountingMetrics
import bg.taxfiller.accounting.model.RecordTypes
import bg.taxfiller.accounting.model.books.AssetTaxRules
import bg.taxfiller.accounting.model.books.BankMovement
import bg.taxfiller.accounting.model.books.BookAccount
import bg.taxfiller.accounting.model.books.BookPeriod
import bg.taxfiller.accounting.model.books.BookPeriodKind
import bg.taxfiller.accounting.model.books.EntryHeader
import bg.taxfiller.accounting.model.books.EntryInput
import bg.taxfiller.accounting.model.books.FixedAsset
import bg.taxfiller.accounting.model.payroll.PayrollRun
import bg.taxfiller.accounting.model.vat.VatPeriod
import bg.taxfiller.accounting.repository.EntityRecordStore
import bg.taxfiller.accounting.repository.JdbcMonthRepository
import bg.taxfiller.accounting.repository.MonthStore
import bg.taxfiller.accounting.repository.books.AccountStore
import bg.taxfiller.accounting.repository.books.AssetStore
import bg.taxfiller.accounting.repository.books.BankStore
import bg.taxfiller.accounting.repository.books.BookReadStore
import bg.taxfiller.accounting.repository.books.JdbcAccountRepository
import bg.taxfiller.accounting.repository.books.JdbcAssetRepository
import bg.taxfiller.accounting.repository.books.JdbcBankRepository
import bg.taxfiller.accounting.repository.books.JdbcBookCheckRepository
import bg.taxfiller.accounting.repository.books.JdbcBookReadRepository
import bg.taxfiller.accounting.repository.books.JdbcBookSnapshotRepository
import bg.taxfiller.accounting.repository.books.JdbcJournalRepository
import bg.taxfiller.accounting.repository.books.JdbcRuleOverrideRepository
import bg.taxfiller.accounting.repository.books.JournalStore
import bg.taxfiller.accounting.repository.profile.ProfileStore
import bg.taxfiller.accounting.repository.vat.EntryStore
import bg.taxfiller.accounting.repository.vat.PeriodStore
import bg.taxfiller.accounting.service.IdempotentCreates
import bg.taxfiller.accounting.service.RecordSupport
import bg.taxfiller.accounting.service.SealedRecords
import bg.taxfiller.accounting.service.SealedValues
import bg.taxfiller.accounting.service.SettingService
import bg.taxfiller.accounting.service.books.AccountKind
import bg.taxfiller.accounting.service.books.AssetBook
import bg.taxfiller.accounting.service.books.AssetKind
import bg.taxfiller.accounting.service.books.AssetService
import bg.taxfiller.accounting.service.books.BankProposer
import bg.taxfiller.accounting.service.books.BookChecks
import bg.taxfiller.accounting.service.books.BookFigures
import bg.taxfiller.accounting.service.books.BookGate
import bg.taxfiller.accounting.service.books.BookHomes
import bg.taxfiller.accounting.service.books.BookLocks
import bg.taxfiller.accounting.service.books.BookPeriodService
import bg.taxfiller.accounting.service.books.BookPeriodStores
import bg.taxfiller.accounting.service.books.BookPeriodTables
import bg.taxfiller.accounting.service.books.BookReadService
import bg.taxfiller.accounting.service.books.BookRecordService
import bg.taxfiller.accounting.service.books.BookRecords
import bg.taxfiller.accounting.service.books.ChartOfAccounts
import bg.taxfiller.accounting.service.books.ChartStarter
import bg.taxfiller.accounting.service.books.DepreciationProposer
import bg.taxfiller.accounting.service.books.DisposalProposer
import bg.taxfiller.accounting.service.books.DraftWriter
import bg.taxfiller.accounting.service.books.Journal
import bg.taxfiller.accounting.service.books.JournalService
import bg.taxfiller.accounting.service.books.MovementService
import bg.taxfiller.accounting.service.books.PayrollProposer
import bg.taxfiller.accounting.service.books.PostingRuleService
import bg.taxfiller.accounting.service.books.ProposalService
import bg.taxfiller.accounting.service.books.Proposer
import bg.taxfiller.accounting.service.books.ReconciliationBooks
import bg.taxfiller.accounting.service.books.ReconciliationService
import bg.taxfiller.accounting.service.books.VatProposer
import bg.taxfiller.accounting.service.books.YearResultProposer
import bg.taxfiller.common.CurrencyCalendar
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcOperations
import org.springframework.jdbc.core.simple.JdbcClient

/** The tables of the books, by what they hold. */
class BookTablesOf(
    jdbc: JdbcClient,
    batch: NamedParameterJdbcOperations,
) {
    val accounts: AccountStore = JdbcAccountRepository(jdbc)
    val journal: JournalStore = JdbcJournalRepository(jdbc, batch)
    val bank: BankStore = JdbcBankRepository(jdbc)
    val assets: AssetStore = JdbcAssetRepository(jdbc)
    val months: MonthStore = JdbcMonthRepository(jdbc, "book_month")
    val years: MonthStore = JdbcMonthRepository(jdbc, "book_year")
    val reads: BookReadStore = JdbcBookReadRepository(jdbc)

    fun byType(): Map<String, EntityRecordStore> =
        mapOf(
            RecordTypes.BOOK_ACCOUNT to accounts,
            RecordTypes.JOURNAL_ENTRY to journal,
            RecordTypes.BANK_MOVEMENT to bank,
            RecordTypes.FIXED_ASSET to assets,
            RecordTypes.BOOK_MONTH to months,
            RecordTypes.BOOK_YEAR to years,
        )
}

/** Where the books are kept, what the module ships for them, and how they look on the wire. */
@Configuration
class BooksStorageConfig {
    @Bean
    fun bookTables(
        jdbc: JdbcClient,
        batch: NamedParameterJdbcOperations,
    ): BookTablesOf = BookTablesOf(jdbc, batch)

    @Bean
    fun bookData(
        props: AccountingProperties,
        json: ObjectMapper,
    ): BookData = BookData.of(props.country, json)

    @Bean
    fun currencyCalendar(props: AccountingProperties): CurrencyCalendar = CurrencyCalendar(props.currencySince)

    @Bean
    fun bookPeriodRows(json: ObjectMapper): RecordRowMapper<BookPeriod> = RecordRowMapper(json, BookPeriod::class.java)

    /** Until the rule pack serves the tax categories (`/corporate`), nobody compares the rate of a record. */
    @Bean
    fun assetTaxRules(): AssetTaxRules = RecordedAssetTaxRules()

    @Bean
    fun bookDtoMapper(
        requests: RequestMapper,
        json: ObjectMapper,
        data: BookData,
    ): BookDtoMapper = BookDtoMapper(requests, json, data.texts, data.rules)

    @Bean
    fun bankDtoMapper(
        requests: RequestMapper,
        data: BookData,
    ): BankDtoMapper = BankDtoMapper(requests, data.texts)

    @Bean
    fun bookReadMapper(
        requests: RequestMapper,
        bank: BankDtoMapper,
        data: BookData,
    ): BookReadMapper = BookReadMapper(requests, bank, data.texts)
}

/** The chart of accounts, the journal and the fixed assets. */
@Configuration
class BooksRecordsConfig(
    private val tables: BookTablesOf,
    private val support: RecordSupport,
    private val creates: IdempotentCreates,
    private val json: ObjectMapper,
    private val values: SealedValues,
) {
    @Bean
    fun bookHomes(
        profiles: ProfileStore,
        currencies: CurrencyCalendar,
    ): BookHomes = BookHomes(profiles, support, currencies)

    @Bean
    fun bookPeriodStores(): BookPeriodStores = BookPeriodStores(tables.months, tables.years)

    @Bean
    fun bookGate(
        homes: BookHomes,
        periods: BookPeriodStores,
        rows: RecordRowMapper<BookPeriod>,
    ): BookGate = BookGate(homes, BookLocks(periods, tables.journal, rows), support)

    @Bean
    fun bookAccounts(gate: BookGate): BookRecordService<BookAccount> {
        val rows = RecordRowMapper(json, BookAccount::class.java)
        val records = BookRecords(tables.accounts, plain(RecordTypes.BOOK_ACCOUNT, rows))
        return BookRecordService(
            AccountKind(tables.accounts, rows),
            records,
            gate,
            creates,
            TypedPatch(json, BookAccount::class.java),
        )
    }

    @Bean
    fun chartOfAccounts(
        accounts: BookRecordService<BookAccount>,
        data: BookData,
    ): ChartOfAccounts = ChartOfAccounts(tables.accounts, RecordRowMapper(json, BookAccount::class.java), accounts, data.accounts)

    @Bean
    fun chartStarter(
        chart: ChartOfAccounts,
        gate: BookGate,
    ): ChartStarter = ChartStarter(chart, gate)

    @Bean
    fun journal(
        chart: ChartOfAccounts,
        gate: BookGate,
        metrics: AccountingMetrics,
    ): Journal = Journal(tables.journal, RecordRowMapper(json, EntryHeader::class.java), chart, gate.locks, support, metrics)

    @Bean
    fun journalService(
        journal: Journal,
        homes: BookHomes,
    ): JournalService = JournalService(tables.journal, journal, homes, support, creates, TypedPatch(json, EntryInput::class.java))

    @Bean
    fun fixedAssets(
        gate: BookGate,
        chart: ChartOfAccounts,
    ): BookRecordService<FixedAsset> {
        val records = BookRecords(tables.assets, plain(RecordTypes.FIXED_ASSET, RecordRowMapper(json, FixedAsset::class.java)))
        val kind = AssetKind(tables.assets, tables.journal, chart)
        return BookRecordService(kind, records, gate, creates, TypedPatch(json, FixedAsset::class.java))
    }

    @Bean
    fun assetBook(rules: AssetTaxRules): AssetBook = AssetBook(tables.assets, RecordRowMapper(json, FixedAsset::class.java), rules)

    @Bean
    fun assetService(
        assets: BookRecordService<FixedAsset>,
        book: AssetBook,
    ): AssetService = AssetService(assets, book, support)

    /** Records of which nothing is personal. */
    private fun <T : Any> plain(
        type: String,
        rows: RecordRowMapper<T>,
    ) = SealedRecords(type, rows, emptySet(), values)
}

/** Posting rules and the drafts they make, bank movements and what they are matched with. */
@Configuration
class BooksPostingConfig(
    private val tables: BookTablesOf,
    private val gate: BookGate,
    private val creates: IdempotentCreates,
    private val json: ObjectMapper,
) {
    @Bean
    fun postingRules(
        jdbc: JdbcClient,
        chart: ChartOfAccounts,
        data: BookData,
    ): PostingRuleService = PostingRuleService(data.rules, JdbcRuleOverrideRepository(jdbc, json), chart, gate.homes, gate.support)

    @Bean
    fun draftWriter(): DraftWriter = DraftWriter(gate.homes, tables.journal)

    @Bean
    fun movementService(
        values: SealedValues,
        chart: ChartOfAccounts,
    ): MovementService {
        val rows = RecordRowMapper(values.json, BankMovement::class.java)
        val sealed = SealedRecords(RecordTypes.BANK_MOVEMENT, rows, BankMovement.SEALED, values)
        return MovementService(tables.bank, sealed, chart, gate, creates)
    }

    @Bean
    fun reconciliationService(
        movements: MovementService,
        journal: Journal,
    ): ReconciliationService = ReconciliationService(movements, ReconciliationBooks(journal, tables.journal, tables.reads), gate, creates)

    @Bean
    fun vatProposer(
        entries: EntryStore,
        periods: PeriodStore,
        rules: PostingRuleService,
        drafts: DraftWriter,
    ): Proposer = VatProposer(entries, periods, RecordRowMapper(json, VatPeriod::class.java), rules, drafts, gate.homes)

    @Bean
    fun payrollProposer(
        payroll: PayrollTablesOf,
        rules: PostingRuleService,
        drafts: DraftWriter,
    ): Proposer = PayrollProposer(payroll.runs, RecordRowMapper(json, PayrollRun::class.java), rules, drafts, gate.support)

    @Bean
    fun bankProposer(
        movements: MovementService,
        rules: PostingRuleService,
        drafts: DraftWriter,
    ): Proposer = BankProposer(movements, rules, drafts, gate)

    @Bean
    fun depreciationProposer(
        assets: AssetBook,
        rules: PostingRuleService,
        drafts: DraftWriter,
    ): Proposer = DepreciationProposer(assets, rules, drafts)

    @Bean
    fun disposalProposer(
        records: BookRecordService<FixedAsset>,
        assets: AssetBook,
        rules: PostingRuleService,
        drafts: DraftWriter,
    ): Proposer = DisposalProposer(records, assets, rules, drafts)

    @Bean
    fun yearResultProposer(
        rules: PostingRuleService,
        drafts: DraftWriter,
    ): Proposer = YearResultProposer(tables.reads, rules, drafts, gate.homes)

    @Bean
    fun proposalService(
        proposers: List<Proposer>,
        journal: Journal,
        entries: JournalService,
        chart: ChartOfAccounts,
    ): ProposalService = ProposalService(proposers, journal, entries, chart, gate, creates)
}

/** What the books add up to, and the months and years they are closed by. */
@Configuration
class BooksClosingConfig(
    private val tables: BookTablesOf,
    private val gate: BookGate,
    private val creates: IdempotentCreates,
    private val rows: RecordRowMapper<BookPeriod>,
) {
    @Bean
    fun bookReadService(
        accounts: BookRecordService<BookAccount>,
        assets: AssetBook,
    ): BookReadService = BookReadService(tables.reads, accounts, assets, gate.homes, gate.support)

    @Bean
    fun bookFigures(
        jdbc: JdbcClient,
        assets: AssetBook,
        reads: BookReadService,
        settings: SettingService,
        metrics: AccountingMetrics,
    ): BookFigures {
        val checks = BookChecks(JdbcBookCheckRepository(jdbc), BookPeriodStores(tables.months, tables.years), rows, assets)
        return BookFigures(checks, reads, settings, metrics)
    }

    @Bean
    fun bookMonths(
        jdbc: JdbcClient,
        json: ObjectMapper,
        figures: BookFigures,
    ): BookPeriodService =
        periods(BookPeriodKind.MONTH, BookPeriodTables(tables.months, rows, JdbcBookSnapshotRepository(jdbc, json), json), figures)

    @Bean
    fun bookYears(
        jdbc: JdbcClient,
        json: ObjectMapper,
        figures: BookFigures,
    ): BookPeriodService =
        periods(BookPeriodKind.YEAR, BookPeriodTables(tables.years, rows, JdbcBookSnapshotRepository(jdbc, json), json), figures)

    private fun periods(
        kind: BookPeriodKind,
        tables: BookPeriodTables,
        figures: BookFigures,
    ) = BookPeriodService(kind, tables, figures, gate, creates)
}
