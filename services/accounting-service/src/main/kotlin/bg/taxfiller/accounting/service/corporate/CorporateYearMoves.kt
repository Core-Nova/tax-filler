package bg.taxfiller.accounting.service.corporate

import bg.taxfiller.accounting.model.AccountingMetrics
import bg.taxfiller.accounting.model.Caller
import bg.taxfiller.accounting.model.EngineUnavailableException
import bg.taxfiller.accounting.model.PeriodIncompleteException
import bg.taxfiller.accounting.model.RecordTypes
import bg.taxfiller.accounting.model.RecordView
import bg.taxfiller.accounting.model.ReturnBlockedException
import bg.taxfiller.accounting.model.Severity
import bg.taxfiller.accounting.model.Stored
import bg.taxfiller.accounting.model.corporate.ClosedYear
import bg.taxfiller.accounting.model.corporate.CorporateEngine
import bg.taxfiller.accounting.model.corporate.CorporateMissing
import bg.taxfiller.accounting.model.corporate.CorporateResult
import bg.taxfiller.accounting.model.corporate.CorporateYear
import bg.taxfiller.accounting.model.corporate.CorporateYearStatus
import bg.taxfiller.accounting.model.corporate.YearComputed
import bg.taxfiller.accounting.model.month.MonthStatus
import bg.taxfiller.accounting.model.month.Step
import bg.taxfiller.accounting.service.MoveCommand
import bg.taxfiller.accounting.service.RecordSupport
import bg.taxfiller.accounting.service.month.MonthMoves
import java.util.UUID

/** Where a move of a year writes beside the year itself. */
data class CorporateOutput(
    val results: CorporateResults,
    val carry: CorporateCarry,
    val metrics: AccountingMetrics,
)

/**
 * Computes and moves a company's tax year. tax-engine is asked outside any transaction, and its answer is stored only on
 * the version of the year it was asked about. Closing keeps the very result that was checked and approved, and hands its
 * registers to the next year.
 */
class CorporateYearMoves(
    private val years: CorporateYearService,
    private val support: RecordSupport,
    private val engine: CorporateEngine,
    private val output: CorporateOutput,
) {
    /** Computes the open year and stores the result, also when a finding blocks it: that is what a person works on. */
    fun compute(
        caller: Caller,
        id: UUID,
        ifMatch: String?,
    ): RecordView<CorporateYear> {
        val result = computed(support.transactions.inFirm(caller.firmId) { years.openYear(caller, id, ifMatch) })
        return support.transactions.inFirm(caller.firmId) {
            val current = years.openYear(caller, id, ifMatch)
            val updated = years.save(current.copy(data = store(caller, current, result)))
            support.history(RecordTypes.CORPORATE_YEAR, updated, support.edited(caller, listOf("computed")))
            years.view(caller, updated)
        }
    }

    fun move(
        caller: Caller,
        id: UUID,
        command: MoveCommand,
    ): RecordView<CorporateYear> {
        val result = if (command.to == MonthStatus.CHECKED) checked(caller, id, command) else null
        return support.transactions.inFirm(caller.firmId) {
            val current = years.locked(caller, id, command.ifMatch)
            val context = years.moveOf(caller, current)
            val move = support.allowed(CorporateYearStatus.MACHINE, current, command.to, context, caller)
            val steps = MonthMoves.after(current.data.steps, current.status, command, Step(caller.sub, support.now()))
            if (move.to == MonthStatus.CLOSED) close(caller, current, steps.closes)
            val stored = if (result != null) store(caller, current, result) else current.data
            val updated = years.save(current.copy(status = move.to, data = stored.copy(steps = steps)))
            val note = MonthMoves.note(move.key, context.alone, steps)
            support.history(RecordTypes.CORPORATE_YEAR, updated, support.moved(caller, current.status, move.to, note))
            output.metrics.corporateMoved(move.to)
            years.view(caller, updated)
        }
    }

    /** Asks tax-engine about the year as it is now; 422 `return_blocked` when a finding keeps it from being filed. */
    private fun checked(
        caller: Caller,
        id: UUID,
        command: MoveCommand,
    ): CorporateResult {
        val read =
            support.transactions.inFirm(caller.firmId) {
                years.locked(caller, id, command.ifMatch).also {
                    support.allowed(CorporateYearStatus.MACHINE, it, command.to, years.moveOf(caller, it), caller)
                }
            }
        val result = computed(read)
        if (result.result.blocked) {
            val codes =
                result.result.findings
                    .filter { it.severity == Severity.BLOCKS_FILING }
                    .map { it.code }
            throw ReturnBlockedException(codes)
        }
        return result
    }

    /** 422 `period_incomplete` while the statements are not entered. */
    private fun computed(year: Stored<CorporateYear>): CorporateResult {
        if (year.data.inputs.statements == null) throw PeriodIncompleteException(listOf(CorporateMissing.STATEMENTS))
        return engine.compute(year.data.taxYear, year.data.inputs)
    }

    private fun store(
        caller: Caller,
        year: Stored<CorporateYear>,
        result: CorporateResult,
    ): CorporateYear {
        output.results.put(year, result)
        val sums = result.result.summary
        val mark = YearComputed(support.now(), caller.sub, result.basis.currency, result.result.blocked, sums.totalDue, sums.taxLoss)
        return year.data.copy(computed = mark)
    }

    private fun close(
        caller: Caller,
        year: Stored<CorporateYear>,
        revision: Int,
    ) {
        val closed = ClosedYear(year.data.inputs, output.results.current(year) ?: throw EngineUnavailableException())
        output.carry.forward(caller, year, closed)
        output.results.close(year, revision, closed, Step(caller.sub, support.now()))
    }
}
