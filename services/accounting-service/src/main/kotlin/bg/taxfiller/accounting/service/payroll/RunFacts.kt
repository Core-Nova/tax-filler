package bg.taxfiller.accounting.service.payroll

import bg.taxfiller.accounting.mapper.RecordRowMapper
import bg.taxfiller.accounting.model.MissingItem
import bg.taxfiller.accounting.model.Stored
import bg.taxfiller.accounting.model.month.MonthStatus
import bg.taxfiller.accounting.model.payroll.CivilPayment
import bg.taxfiller.accounting.model.payroll.EmploymentContract
import bg.taxfiller.accounting.model.payroll.FiledResult
import bg.taxfiller.accounting.model.payroll.PayrollAbsence
import bg.taxfiller.accounting.model.payroll.PayrollMissing
import bg.taxfiller.accounting.model.payroll.PayrollPerson
import bg.taxfiller.accounting.model.payroll.PayrollRun
import bg.taxfiller.accounting.model.payroll.RunInput
import bg.taxfiller.accounting.model.payroll.RunResult
import bg.taxfiller.accounting.model.payroll.StoredInput
import bg.taxfiller.accounting.model.profile.PayrollFacts
import bg.taxfiller.accounting.model.profile.ProfileData
import bg.taxfiller.accounting.repository.payroll.PayrollRecordStore
import bg.taxfiller.accounting.repository.payroll.RunStore
import bg.taxfiller.accounting.repository.profile.ProfileStore
import bg.taxfiller.accounting.service.SealedRecords
import bg.taxfiller.accounting.service.month.sha256
import java.math.BigDecimal
import java.util.UUID

/** Everything one payroll month is computed from. [stamp] changes when any of it does. */
data class RunFacts(
    val run: Stored<PayrollRun>,
    val employer: PayrollFacts?,
    val people: Map<UUID, PayrollPerson>,
    val contracts: List<Stored<EmploymentContract>>,
    val absences: Map<UUID, List<PayrollAbsence>>,
    val payments: List<Stored<CivilPayment>>,
    val inputs: Map<UUID, RunInput>,
    /** The gross of each contract in the month before, as it was closed. */
    val previousGross: Map<UUID, BigDecimal>,
    val previousOpen: Boolean,
    /** What was filed before the month was reopened; a correction is made against it. */
    val filed: FiledResult?,
    val stamp: String,
) {
    /** What the month still needs; the blocking ones must be gone before it can be computed. */
    fun missing(): List<MissingItem> {
        val month = run.data.month
        val used = contracts.map { it.data.personId }.toSet() + payments.map { it.data.personId }
        val nameless = used.count { people[it]?.identifier == null }
        val changed =
            contracts.count { contract ->
                contract.data
                    .termsIn(month)
                    .distinctBy { it.terms.computedTerms() }
                    .size > 1
            }
        val grounds = contracts.size + payments.size
        return listOfNotNull(
            MissingItem(PayrollMissing.NO_PEOPLE).takeIf { grounds == 0 },
            MissingItem(PayrollMissing.TOO_MANY, grounds).takeIf { grounds > MAX_GROUNDS },
            MissingItem(PayrollMissing.PERSON_IDENTIFIER, nameless).takeIf { nameless > 0 },
            MissingItem(PayrollMissing.TERMS_CHANGED, changed).takeIf { changed > 0 },
            MissingItem(PayrollMissing.PREVIOUS_MONTH_OPEN, blocking = false).takeIf { previousOpen },
        )
    }

    companion object {
        /** Contracts and payments of one month: each is one call to tax-engine, one after the other. */
        const val MAX_GROUNDS = 1000
    }
}

/** The tables a payroll month is read from. */
data class RunSources(
    val runs: RunStore,
    val profiles: ProfileStore,
    val people: PayrollRecordStore,
    val contracts: PayrollRecordStore,
    val absences: PayrollRecordStore,
    val payments: PayrollRecordStore,
    val inputs: RunInputs,
    val results: RunResults,
)

/** How the rows of those tables are read. */
data class RunRows(
    val runs: RecordRowMapper<PayrollRun>,
    val profiles: RecordRowMapper<ProfileData>,
    val people: SealedRecords<PayrollPerson>,
    val contracts: SealedRecords<EmploymentContract>,
    val absences: SealedRecords<PayrollAbsence>,
    val payments: SealedRecords<CivilPayment>,
)

/** Reads everything a payroll month is computed from, in the caller's transaction. */
class RunFactsReader(
    private val sources: RunSources,
    private val rows: RunRows,
) {
    fun read(run: Stored<PayrollRun>): RunFacts {
        val firm = run.firmId
        val month = run.data.month
        val profile = sources.profiles.ofEntity(firm, run.entityId)?.let(rows.profiles::toModel)
        val contracts = rows.contracts.open(firm, sources.contracts.ofEntity(firm, run.entityId, month))
        val payments = rows.payments.open(firm, sources.payments.ofEntity(firm, run.entityId, month))
        val absences = rows.absences.open(firm, sources.absences.ofEntity(firm, run.entityId, month))
        val ids = contracts.map { it.data.personId } + payments.map { it.data.personId }
        val people = rows.people.open(firm, sources.people.ofIds(firm, ids.distinct()))
        val inputs = sources.inputs.ofRun(firm, run.id)
        val before = sources.runs.ofMonth(firm, run.entityId, month.minusMonths(1))?.let(rows.runs::toModel)
        val closed = before?.let { sources.results.lastClosed(it) }
        val records = listOfNotNull(profile) + contracts + payments + absences + people
        return RunFacts(
            run = run,
            employer = profile?.data?.payrollIn(month),
            people = people.associate { it.id to it.data },
            contracts = contracts,
            absences = absences.map { it.data }.groupBy { it.contractId },
            payments = payments,
            inputs = inputs.associate { it.contractId to it.input },
            previousGross = grossOf(closed),
            previousOpen = before != null && before.status !in MonthStatus.DONE,
            filed = filed(run),
            stamp = stamp(run, records, inputs, before?.data?.steps?.closes),
        )
    }

    private fun filed(run: Stored<PayrollRun>): FiledResult? {
        val revision = run.data.filedRevision ?: return null
        return sources.results.closed(run, revision)?.let { FiledResult(revision, it) }
    }

    private fun grossOf(result: RunResult?): Map<UUID, BigDecimal> =
        result
            ?.slips
            .orEmpty()
            .mapNotNull { slip -> slip.pay?.let { slip.ref to it.totals.gross } }
            .toMap()

    /** Ids and versions only, so nothing personal is hashed. */
    private fun stamp(
        run: Stored<PayrollRun>,
        records: List<Stored<*>>,
        inputs: List<StoredInput>,
        previousCloses: Int?,
    ): String {
        val lines =
            records.map { "${it.id} ${it.version}" } + inputs.map { "${it.id} ${it.version}" } +
                "figures ${run.data.figures}" + "previous $previousCloses"
        return sha256(lines.sorted().joinToString("\n").toByteArray())
    }
}
