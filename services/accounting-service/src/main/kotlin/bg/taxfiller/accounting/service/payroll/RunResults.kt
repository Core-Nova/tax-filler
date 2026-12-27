package bg.taxfiller.accounting.service.payroll

import bg.taxfiller.accounting.model.Stored
import bg.taxfiller.accounting.model.payroll.PayrollRun
import bg.taxfiller.accounting.model.payroll.PayrollSnapshot
import bg.taxfiller.accounting.model.payroll.RunResult
import bg.taxfiller.accounting.repository.payroll.RunSnapshotStore
import bg.taxfiller.accounting.service.SealedRef
import bg.taxfiller.accounting.service.SealedValues
import bg.taxfiller.accounting.service.month.sha256
import java.time.Instant
import java.util.UUID

/** What payroll months were computed to and closed with: sealed, one JSON each; in the caller's transaction. */
class RunResults(
    private val snapshots: RunSnapshotStore,
    private val values: SealedValues,
) {
    /** What the month was last computed to, or null. */
    fun current(run: Stored<PayrollRun>): RunResult? = values.find(SealedRef(run.firmId, COMPUTED, run.id), RunResult::class.java)

    fun put(
        run: Stored<PayrollRun>,
        result: RunResult,
    ) = values.put(SealedRef(run.firmId, COMPUTED, run.id), result)

    /** Forgets the computed result of a month about to be deleted. */
    fun forget(run: Stored<PayrollRun>) = values.delete(SealedRef(run.firmId, COMPUTED, run.id))

    /** Every close of the month, newest first. */
    fun closes(run: Stored<PayrollRun>): List<PayrollSnapshot> = snapshots.ofRun(run.firmId, run.id)

    /** What close [revision] kept, or null when there is no such close. */
    fun closed(
        run: Stored<PayrollRun>,
        revision: Int,
    ): RunResult? = closes(run).firstOrNull { it.revision == revision }?.let { open(run, it) }

    fun lastClosed(run: Stored<PayrollRun>): RunResult? = closes(run).firstOrNull()?.let { open(run, it) }

    private fun open(
        run: Stored<PayrollRun>,
        snapshot: PayrollSnapshot,
    ): RunResult? = values.find(SealedRef(run.firmId, CLOSED, snapshot.id), RunResult::class.java)

    /** Keeps [result] as close [revision]: exactly what was checked and approved, never computed again. */
    fun close(
        run: Stored<PayrollRun>,
        revision: Int,
        result: RunResult,
        by: String,
        at: Instant,
    ) {
        val checksum = sha256(values.json.writeValueAsBytes(result))
        val snapshot = PayrollSnapshot(UUID.randomUUID(), run.id, revision, result.pack, result.totals, checksum, at, by)
        snapshots.insert(run.firmId, snapshot)
        values.put(SealedRef(run.firmId, CLOSED, snapshot.id), result)
    }

    companion object {
        const val COMPUTED = "payroll_run"
        const val CLOSED = "payroll_snapshot"
    }
}
