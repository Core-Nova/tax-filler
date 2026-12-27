package bg.taxfiller.accounting.service.vat

import bg.taxfiller.accounting.model.Caller
import bg.taxfiller.accounting.model.RecordView
import bg.taxfiller.accounting.model.vat.ComputedReturn
import bg.taxfiller.accounting.model.vat.Ledger
import bg.taxfiller.accounting.model.vat.LedgerSummary
import bg.taxfiller.accounting.model.vat.MissingItem
import bg.taxfiller.accounting.model.vat.MonthView
import bg.taxfiller.accounting.model.vat.PeriodStatus
import bg.taxfiller.accounting.model.vat.ReturnFile
import bg.taxfiller.accounting.model.vat.Snapshot
import bg.taxfiller.accounting.model.vat.VatEngine
import bg.taxfiller.accounting.model.vat.VatPeriod
import bg.taxfiller.accounting.repository.vat.SnapshotStore
import bg.taxfiller.accounting.service.RecordSupport
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.web.ProblemException
import java.util.UUID

/** What the month screen shows, and what a month was closed with. */
class MonthViewService(
    private val periods: PeriodService,
    private val support: RecordSupport,
    private val assembler: ReturnAssembler,
    private val checks: MonthChecks,
    private val engine: VatEngine,
    private val snapshots: SnapshotStore,
) {
    /** What the database says of the month; [input] is null when it cannot be computed ([problem] says why). */
    private class Known(
        val period: RecordView<VatPeriod>,
        val ledgers: Map<Ledger, LedgerSummary>,
        val missing: List<MissingItem>,
        val snapshot: Snapshot?,
        val input: MonthInput?,
        val problem: String?,
    )

    /**
     * The month with its return: the snapshot's once closed, else computed now. When practice-service or tax-engine
     * cannot answer, the ledgers are shown all the same and `engineProblem` carries the code.
     */
    fun view(
        caller: Caller,
        id: UUID,
    ): MonthView {
        val known = support.transactions.inFirm(caller.firmId) { known(caller, id) }
        val closed = known.period.record.status in setOf(PeriodStatus.CLOSED, PeriodStatus.FILED)
        var problem = known.problem
        var computed: ComputedReturn? = known.snapshot?.result.takeIf { closed }
        if (!closed && known.input != null) {
            try {
                computed = engine.compute(assembler.request(known.input))
            } catch (e: ProblemException) {
                problem = e.code
            }
        }
        return MonthView(known.period, known.ledgers, known.missing, computed, problem, known.snapshot?.revision)
    }

    private fun known(
        caller: Caller,
        id: UUID,
    ): Known {
        val period = periods.read(caller, id)
        var problem: String? = null
        val input =
            try {
                assembler.read(period)
            } catch (e: ProblemException) {
                problem = e.code
                null
            }
        val ledgers = checks.summaries(period)
        val missing = if (period.status == PeriodStatus.OPEN) checks.missing(period, input?.profile, ledgers) else emptyList()
        return Known(periods.view(caller, period), ledgers, missing, snapshots.latest(caller.firmId, id), input, problem)
    }

    /** Every close of the month, newest first. */
    fun snapshots(
        caller: Caller,
        id: UUID,
    ): List<Snapshot> =
        support.transactions.inFirm(caller.firmId) {
            periods.read(caller, id)
            snapshots.ofPeriod(caller.firmId, id)
        }

    /** One file of one close, by its name. */
    fun file(
        caller: Caller,
        id: UUID,
        revision: Int,
        name: String,
    ): ReturnFile =
        support.transactions.inFirm(caller.firmId) {
            val snapshot = snapshots.find(caller.firmId, id, revision) ?: throw NotFoundException()
            snapshots.file(caller.firmId, snapshot.id, name) ?: throw NotFoundException()
        }
}
