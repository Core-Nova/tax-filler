package bg.taxfiller.accounting.service.payroll

import bg.taxfiller.accounting.mapper.RecordRowMapper
import bg.taxfiller.accounting.model.PayrollMonthLockedException
import bg.taxfiller.accounting.model.month.MonthStatus
import bg.taxfiller.accounting.model.payroll.PayrollRun
import bg.taxfiller.accounting.repository.payroll.RunStore
import java.time.YearMonth
import java.util.UUID

/** Keeps a month that was checked or closed as it is while the records it was made from are edited. */
class RunLocks(
    private val runs: RunStore,
    private val rows: RecordRowMapper<PayrollRun>,
) {
    /**
     * Fails (409 `payroll_month_locked`) when the change says something else of a month of the entity that is no longer
     * open. The months are held until the caller's transaction ends, so none is checked while the change is written.
     */
    fun require(
        firmId: UUID,
        entityId: UUID,
        changes: (YearMonth) -> Boolean,
    ) {
        val locked =
            runs
                .shareOfEntity(firmId, entityId)
                .filter { it.status != MonthStatus.OPEN }
                .map { rows.toModel(it).data.month }
                .filter(changes)
        if (locked.isNotEmpty()) throw PayrollMonthLockedException(locked)
    }
}
