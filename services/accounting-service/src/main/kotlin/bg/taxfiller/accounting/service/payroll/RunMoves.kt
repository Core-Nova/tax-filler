package bg.taxfiller.accounting.service.payroll

import bg.taxfiller.accounting.event.AccountingEventRecorder
import bg.taxfiller.accounting.event.PeriodFacts
import bg.taxfiller.accounting.model.AccountingMetrics
import bg.taxfiller.accounting.model.Caller
import bg.taxfiller.accounting.model.EngineUnavailableException
import bg.taxfiller.accounting.model.EntityDirectory
import bg.taxfiller.accounting.model.EntriesChangedException
import bg.taxfiller.accounting.model.PayrollBlockedException
import bg.taxfiller.accounting.model.PeriodIncompleteException
import bg.taxfiller.accounting.model.PracticeUnavailableException
import bg.taxfiller.accounting.model.RecordTypes
import bg.taxfiller.accounting.model.RecordView
import bg.taxfiller.accounting.model.Severity
import bg.taxfiller.accounting.model.Stored
import bg.taxfiller.accounting.model.month.MonthStatus
import bg.taxfiller.accounting.model.month.MonthSteps
import bg.taxfiller.accounting.model.month.Step
import bg.taxfiller.accounting.model.payroll.ComputedMark
import bg.taxfiller.accounting.model.payroll.PayrollMissing
import bg.taxfiller.accounting.model.payroll.PayrollRun
import bg.taxfiller.accounting.model.payroll.RunResult
import bg.taxfiller.accounting.model.payroll.RunStatus
import bg.taxfiller.accounting.service.MoveCommand
import bg.taxfiller.accounting.service.RecordSupport
import bg.taxfiller.accounting.service.month.MonthMoves
import java.util.UUID

/** Computes a month: what must be there, who the employer is, then tax-engine. Called outside a transaction. */
class RunComputation(
    private val calculator: RunCalculator,
    private val entities: EntityDirectory,
) {
    /** 422 `period_incomplete` while something the month cannot be computed without is missing. */
    fun compute(facts: RunFacts): RunResult {
        val missing = facts.missing().filter { it.blocking }.map { it.code }
        if (missing.isNotEmpty()) throw PeriodIncompleteException(missing)
        val entity = entities.find(facts.run.entityId) ?: throw PracticeUnavailableException()
        val employer = entity.registerId ?: throw PeriodIncompleteException(listOf(PayrollMissing.EMPLOYER_IDENTIFIER))
        return calculator.compute(facts, employer)
    }
}

/** Where a move writes beside the month itself. */
data class RunOutput(
    val results: RunResults,
    val events: AccountingEventRecorder,
    val metrics: AccountingMetrics,
)

/**
 * Computes and moves a payroll month. Computing and checking ask tax-engine outside any transaction and are written only
 * if nothing the month is made from changed meanwhile. Closing keeps the very result that was checked and approved.
 */
class RunMoves(
    private val runs: RunService,
    private val support: RecordSupport,
    private val facts: RunFactsReader,
    private val computation: RunComputation,
    private val output: RunOutput,
) {
    /** Computes the open month and stores the result, also when a finding blocks it: that is what a person works on. */
    fun compute(
        caller: Caller,
        id: UUID,
        ifMatch: String?,
    ): RecordView<PayrollRun> {
        val read = support.transactions.inFirm(caller.firmId) { facts.read(runs.openRun(caller, id, ifMatch)) }
        val result = computation.compute(read)
        return support.transactions.inFirm(caller.firmId) {
            val current = runs.openRun(caller, id, ifMatch)
            requireUnchanged(current, result.stamp)
            val updated = runs.save(current.copy(data = store(caller, current, result)))
            support.history(RecordTypes.PAYROLL_RUN, updated, support.edited(caller, listOf("computed")))
            runs.view(caller, updated)
        }
    }

    fun move(
        caller: Caller,
        id: UUID,
        command: MoveCommand,
    ): RecordView<PayrollRun> {
        val computed = if (command.to == MonthStatus.CHECKED) checked(caller, id, command) else null
        return support.transactions.inFirm(caller.firmId) {
            val current = runs.locked(caller, id, command.ifMatch)
            val context = runs.moveOf(caller, current)
            val move = support.allowed(RunStatus.MACHINE, current, command.to, context, caller)
            if (move.to in SETTLED) requireUnchanged(current, computed?.stamp ?: current.data.computed?.stamp)
            val steps = MonthMoves.after(current.data.steps, current.status, command, Step(caller.sub, support.now()))
            if (move.to == MonthStatus.CLOSED) close(caller, current, steps.closes)
            val stored = if (computed != null) store(caller, current, computed) else current.data
            val updated = runs.save(current.copy(status = move.to, data = stepped(stored, steps, move.to)))
            val note = MonthMoves.note(move.key, context.alone, steps)
            support.history(RecordTypes.PAYROLL_RUN, updated, support.moved(caller, current.status, move.to, note))
            output.events.payrollRunMoved(caller.eventActorId, factsOf(updated, current.status))
            output.metrics.payrollMoved(move.to)
            runs.view(caller, updated)
        }
    }

    /** The month after a move; filing remembers which close was filed. */
    private fun stepped(
        data: PayrollRun,
        steps: MonthSteps,
        to: String,
    ) = data.copy(steps = steps, filedRevision = if (to == MonthStatus.FILED) steps.closes else data.filedRevision)

    /** Asks tax-engine about the month as it is now; 422 `payroll_blocked` when a finding keeps it from being filed. */
    private fun checked(
        caller: Caller,
        id: UUID,
        command: MoveCommand,
    ): RunResult {
        val read =
            support.transactions.inFirm(caller.firmId) {
                val current = runs.locked(caller, id, command.ifMatch)
                support.allowed(RunStatus.MACHINE, current, command.to, runs.moveOf(caller, current), caller)
                facts.read(current)
            }
        val result = computation.compute(read)
        if (result.blocked()) {
            throw PayrollBlockedException(result.findings().filter { it.severity == Severity.BLOCKS_FILING }.map { it.code })
        }
        return result
    }

    /** Fails (409 `entries_changed`) when what the month is made from is no longer what [stamp] was computed of. */
    private fun requireUnchanged(
        current: Stored<PayrollRun>,
        stamp: String?,
    ) {
        if (facts.read(current).stamp != stamp) throw EntriesChangedException()
    }

    private fun store(
        caller: Caller,
        run: Stored<PayrollRun>,
        result: RunResult,
    ): PayrollRun {
        output.results.put(run, result)
        val mark = ComputedMark(support.now(), caller.sub, result.stamp, result.pack.currency, result.blocked(), result.totals)
        return run.data.copy(computed = mark)
    }

    private fun close(
        caller: Caller,
        run: Stored<PayrollRun>,
        revision: Int,
    ) {
        val result = output.results.current(run) ?: throw EngineUnavailableException()
        output.results.close(run, revision, result, caller.sub, support.now())
    }

    private fun factsOf(
        run: Stored<PayrollRun>,
        from: String,
    ) = PeriodFacts(run.firmId, run.id, run.clientId, run.entityId, run.data.month, from, run.status)

    private companion object {
        /** The moves that say the computed result is right: it must be the one of the records as they are. */
        val SETTLED = setOf(MonthStatus.CHECKED, MonthStatus.APPROVED, MonthStatus.CLOSED)
    }
}
