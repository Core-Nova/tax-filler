package bg.taxfiller.accounting.config

import bg.taxfiller.accounting.event.AccountingEventRecorder
import bg.taxfiller.accounting.mapper.RecordRowMapper
import bg.taxfiller.accounting.mapper.RequestMapper
import bg.taxfiller.accounting.mapper.TypedPatch
import bg.taxfiller.accounting.mapper.payroll.PayrollDtoMapper
import bg.taxfiller.accounting.mapper.payroll.RunDtoMapper
import bg.taxfiller.accounting.model.AccountingMetrics
import bg.taxfiller.accounting.model.EntityDirectory
import bg.taxfiller.accounting.model.RecordTypes
import bg.taxfiller.accounting.model.payroll.CivilPayment
import bg.taxfiller.accounting.model.payroll.ContractTerms
import bg.taxfiller.accounting.model.payroll.EmploymentContract
import bg.taxfiller.accounting.model.payroll.PayrollAbsence
import bg.taxfiller.accounting.model.payroll.PayrollEngine
import bg.taxfiller.accounting.model.payroll.PayrollPerson
import bg.taxfiller.accounting.model.payroll.PayrollRun
import bg.taxfiller.accounting.model.payroll.RunFigures
import bg.taxfiller.accounting.model.profile.ProfileData
import bg.taxfiller.accounting.repository.EntityRecordStore
import bg.taxfiller.accounting.repository.payroll.JdbcPayrollRecordRepository
import bg.taxfiller.accounting.repository.payroll.JdbcRunInputRepository
import bg.taxfiller.accounting.repository.payroll.JdbcRunRepository
import bg.taxfiller.accounting.repository.payroll.JdbcRunSnapshotRepository
import bg.taxfiller.accounting.repository.payroll.PayrollRecordStore
import bg.taxfiller.accounting.repository.payroll.PayrollTables
import bg.taxfiller.accounting.repository.payroll.RunStore
import bg.taxfiller.accounting.repository.profile.ProfileStore
import bg.taxfiller.accounting.service.IdempotentCreates
import bg.taxfiller.accounting.service.RecordSupport
import bg.taxfiller.accounting.service.SealedRecords
import bg.taxfiller.accounting.service.SealedValues
import bg.taxfiller.accounting.service.SettingService
import bg.taxfiller.accounting.service.payroll.AbsenceKind
import bg.taxfiller.accounting.service.payroll.CivilPaymentKind
import bg.taxfiller.accounting.service.payroll.ContractAmendments
import bg.taxfiller.accounting.service.payroll.ContractKind
import bg.taxfiller.accounting.service.payroll.PayrollRecordService
import bg.taxfiller.accounting.service.payroll.PayrollRecords
import bg.taxfiller.accounting.service.payroll.PersonKind
import bg.taxfiller.accounting.service.payroll.PersonOfRecord
import bg.taxfiller.accounting.service.payroll.RunCalculator
import bg.taxfiller.accounting.service.payroll.RunComputation
import bg.taxfiller.accounting.service.payroll.RunCorrections
import bg.taxfiller.accounting.service.payroll.RunFactsReader
import bg.taxfiller.accounting.service.payroll.RunInputs
import bg.taxfiller.accounting.service.payroll.RunLocks
import bg.taxfiller.accounting.service.payroll.RunMoves
import bg.taxfiller.accounting.service.payroll.RunOutput
import bg.taxfiller.accounting.service.payroll.RunReads
import bg.taxfiller.accounting.service.payroll.RunResults
import bg.taxfiller.accounting.service.payroll.RunRows
import bg.taxfiller.accounting.service.payroll.RunService
import bg.taxfiller.accounting.service.payroll.RunSources
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.simple.JdbcClient

/** The payroll tables, by what they hold. */
class PayrollTablesOf(
    jdbc: JdbcClient,
) {
    val people: PayrollRecordStore = JdbcPayrollRecordRepository(jdbc, PayrollTables.PERSON)
    val contracts: PayrollRecordStore = JdbcPayrollRecordRepository(jdbc, PayrollTables.CONTRACT)
    val absences: PayrollRecordStore = JdbcPayrollRecordRepository(jdbc, PayrollTables.ABSENCE)
    val payments: PayrollRecordStore = JdbcPayrollRecordRepository(jdbc, PayrollTables.CIVIL_PAYMENT)
    val runs: RunStore = JdbcRunRepository(jdbc)

    fun byType(): Map<String, EntityRecordStore> =
        mapOf(
            RecordTypes.PAYROLL_PERSON to people,
            RecordTypes.PAYROLL_CONTRACT to contracts,
            RecordTypes.PAYROLL_ABSENCE to absences,
            RecordTypes.PAYROLL_CIVIL_PAYMENT to payments,
            RecordTypes.PAYROLL_RUN to runs,
        )
}

/** Where payroll is kept: its tables, what of them is sealed, and what is entered and computed for a month. */
@Configuration
class PayrollStorageConfig {
    @Bean
    fun payrollTables(jdbc: JdbcClient): PayrollTablesOf = PayrollTablesOf(jdbc)

    @Bean
    fun runInputs(
        jdbc: JdbcClient,
        values: SealedValues,
    ): RunInputs = RunInputs(JdbcRunInputRepository(jdbc), values)

    @Bean
    fun runResults(
        jdbc: JdbcClient,
        json: ObjectMapper,
        values: SealedValues,
    ): RunResults = RunResults(JdbcRunSnapshotRepository(jdbc, json), values)

    @Bean
    fun runSources(
        tables: PayrollTablesOf,
        profiles: ProfileStore,
        inputs: RunInputs,
        results: RunResults,
    ): RunSources = RunSources(tables.runs, profiles, tables.people, tables.contracts, tables.absences, tables.payments, inputs, results)

    @Bean
    fun runRows(
        json: ObjectMapper,
        profileRows: RecordRowMapper<ProfileData>,
        values: SealedValues,
    ): RunRows =
        RunRows(
            RecordRowMapper(json, PayrollRun::class.java),
            profileRows,
            sealed(RecordTypes.PAYROLL_PERSON, PayrollPerson::class.java, PayrollPerson.SEALED, values),
            sealed(RecordTypes.PAYROLL_CONTRACT, EmploymentContract::class.java, emptySet(), values),
            sealed(RecordTypes.PAYROLL_ABSENCE, PayrollAbsence::class.java, PayrollAbsence.SEALED, values),
            sealed(RecordTypes.PAYROLL_CIVIL_PAYMENT, CivilPayment::class.java, emptySet(), values),
        )

    private fun <T : Any> sealed(
        type: String,
        dataClass: Class<T>,
        fields: Set<String>,
        values: SealedValues,
    ) = SealedRecords(type, RecordRowMapper(values.json, dataClass), fields, values)

    @Bean
    fun payrollDtoMapper(
        requests: RequestMapper,
        json: ObjectMapper,
    ): PayrollDtoMapper = PayrollDtoMapper(requests, json)

    @Bean
    fun runDtoMapper(requests: RequestMapper): RunDtoMapper = RunDtoMapper(requests)
}

/** People, contracts, absences and civil payments. */
@Configuration
class PayrollRecordsConfig(
    private val tables: PayrollTablesOf,
    private val rows: RunRows,
    private val support: RecordSupport,
    private val creates: IdempotentCreates,
    private val json: ObjectMapper,
) {
    private val locks = RunLocks(tables.runs, rows.runs)
    private val personOf = PersonOfRecord(tables.people)

    @Bean
    fun payrollPeople(profiles: ProfileStore): PayrollRecordService<PayrollPerson> {
        val kind = PersonKind(profiles, tables.people, rows.people, tables.contracts, tables.payments)
        val records = PayrollRecords(tables.people, rows.people)
        return PayrollRecordService(kind, records, locks, support, creates, TypedPatch(json, PayrollPerson::class.java))
    }

    @Bean
    fun payrollContracts(inputs: RunInputs): PayrollRecordService<EmploymentContract> {
        val absences = PayrollRecords(tables.absences, rows.absences)
        val kind = ContractKind(tables.contracts, RecordRowMapper(json, EmploymentContract::class.java), absences, personOf, inputs)
        val records = PayrollRecords(tables.contracts, rows.contracts)
        return PayrollRecordService(kind, records, locks, support, creates, TypedPatch(json, EmploymentContract::class.java))
    }

    @Bean
    fun payrollAbsences(): PayrollRecordService<PayrollAbsence> {
        val contractRows = RecordRowMapper(json, EmploymentContract::class.java)
        val kind = AbsenceKind(tables.absences, rows.absences, tables.contracts, contractRows)
        val records = PayrollRecords(tables.absences, rows.absences)
        return PayrollRecordService(kind, records, locks, support, creates, TypedPatch(json, PayrollAbsence::class.java))
    }

    @Bean
    fun payrollCivilPayments(): PayrollRecordService<CivilPayment> {
        val kind = CivilPaymentKind(tables.payments, RecordRowMapper(json, CivilPayment::class.java), personOf)
        val records = PayrollRecords(tables.payments, rows.payments)
        return PayrollRecordService(kind, records, locks, support, creates, TypedPatch(json, CivilPayment::class.java))
    }

    @Bean
    fun contractAmendments(contracts: PayrollRecordService<EmploymentContract>): ContractAmendments =
        ContractAmendments(contracts, TypedPatch(json, ContractTerms::class.java))
}

/** The payroll months and the calls to tax-engine. */
@Configuration
class PayrollRunConfig {
    @Bean
    @Suppress("LongParameterList") // wiring only
    fun runService(
        sources: RunSources,
        rows: RunRows,
        support: RecordSupport,
        settings: SettingService,
        creates: IdempotentCreates,
        json: ObjectMapper,
    ): RunService = RunService(sources, rows, support, settings, creates, TypedPatch(json, RunFigures::class.java))

    @Bean
    fun runFactsReader(
        sources: RunSources,
        rows: RunRows,
    ): RunFactsReader = RunFactsReader(sources, rows)

    @Bean
    fun runComputation(
        engine: PayrollEngine,
        entities: EntityDirectory,
    ): RunComputation = RunComputation(RunCalculator(engine, RunCorrections(engine)), entities)

    @Bean
    @Suppress("LongParameterList") // wiring only
    fun runMoves(
        runs: RunService,
        support: RecordSupport,
        facts: RunFactsReader,
        computation: RunComputation,
        results: RunResults,
        events: AccountingEventRecorder,
        metrics: AccountingMetrics,
    ): RunMoves = RunMoves(runs, support, facts, computation, RunOutput(results, events, metrics))

    @Bean
    fun runReads(
        runs: RunService,
        support: RecordSupport,
        facts: RunFactsReader,
        results: RunResults,
    ): RunReads = RunReads(runs, support, facts, results)
}
