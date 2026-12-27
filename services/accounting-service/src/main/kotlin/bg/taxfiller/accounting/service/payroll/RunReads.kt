package bg.taxfiller.accounting.service.payroll

import bg.taxfiller.accounting.model.AccountingPermissions
import bg.taxfiller.accounting.model.Caller
import bg.taxfiller.accounting.model.PayrollNotComputedException
import bg.taxfiller.accounting.model.RecordTypes
import bg.taxfiller.accounting.model.Stored
import bg.taxfiller.accounting.model.month.MonthStatus
import bg.taxfiller.accounting.model.payroll.ContractInput
import bg.taxfiller.accounting.model.payroll.PayrollRun
import bg.taxfiller.accounting.model.payroll.PayrollSnapshot
import bg.taxfiller.accounting.model.payroll.Payslip
import bg.taxfiller.accounting.model.payroll.RunInput
import bg.taxfiller.accounting.model.payroll.RunMonthView
import bg.taxfiller.accounting.model.payroll.ShownResult
import bg.taxfiller.accounting.service.RecordSupport
import bg.taxfiller.web.NotFoundException
import java.util.UUID

/**
 * What a payroll month shows, from what is stored: tax-engine is not asked, so a month can be read while it is down. A
 * closed month speaks through its last close; an open one through its last computation, which may be [stale][RunMonthView].
 */
class RunReads(
    private val runs: RunService,
    private val support: RecordSupport,
    private val facts: RunFactsReader,
    private val results: RunResults,
) {
    fun view(
        caller: Caller,
        id: UUID,
    ): RunMonthView =
        support.transactions.inFirm(caller.firmId) {
            val run = runs.read(caller, id)
            val done = run.status in MonthStatus.DONE
            val now = if (done) null else facts.read(run)
            val shown = shown(run)
            RunMonthView(
                run = runs.view(caller, run),
                missing = now?.missing().orEmpty(),
                stale = now != null && shown != null && shown.result.stamp != now.stamp,
                result = shown?.result,
                snapshotRevision = shown?.revision,
            )
        }

    /** The result the month shows, or the one of close [revision]; 404 without that close, 409 while there is none. */
    fun result(
        caller: Caller,
        id: UUID,
        revision: Int?,
    ): ShownResult =
        support.transactions.inFirm(caller.firmId) {
            val run = runs.read(caller, id)
            if (revision == null) {
                shown(run) ?: throw PayrollNotComputedException()
            } else {
                ShownResult(revision, results.closed(run, revision) ?: throw NotFoundException())
            }
        }

    private fun shown(run: Stored<PayrollRun>): ShownResult? {
        val revision =
            run.data.steps.closes
                .takeIf { run.status in MonthStatus.DONE }
        val result = if (revision == null) results.current(run) else results.closed(run, revision)
        return result?.let { ShownResult(revision, it) }
    }

    /**
     * One person's pay on one ground. The access decision is made on that person as well, so its record says whose pay
     * was read and by whom.
     */
    fun payslip(
        caller: Caller,
        id: UUID,
        ref: UUID,
        revision: Int?,
    ): Pair<ShownResult, Payslip> {
        val shown = result(caller, id, revision)
        val slip = shown.result.slips.firstOrNull { it.ref == ref } ?: throw NotFoundException()
        val run = runs.get(caller, id).record
        support.requireOn(caller, AccountingPermissions.PAYROLL_READ, RecordTypes.PAYROLL_PERSON, slip.personId, run.clientId)
        return shown to slip
    }

    /** What was entered for every contract in force in the month, also where nothing was. */
    fun inputs(
        caller: Caller,
        id: UUID,
    ): List<ContractInput> =
        support.transactions.inFirm(caller.firmId) {
            val now = facts.read(runs.read(caller, id))
            now.contracts
                .map { contract ->
                    val person = now.people.getValue(contract.data.personId)
                    val input = now.inputs[contract.id]
                    ContractInput(
                        contract.id,
                        contract.data.personId,
                        person.fullName(),
                        contract.data.number,
                        input != null,
                        input ?: RunInput(),
                    )
                }.sortedBy { it.personName }
        }

    /** Every close of the month, newest first. */
    fun snapshots(
        caller: Caller,
        id: UUID,
    ): List<PayrollSnapshot> = support.transactions.inFirm(caller.firmId) { results.closes(runs.read(caller, id)) }
}
