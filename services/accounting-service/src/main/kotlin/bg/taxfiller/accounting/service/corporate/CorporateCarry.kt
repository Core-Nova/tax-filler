package bg.taxfiller.accounting.service.corporate

import bg.taxfiller.accounting.mapper.RecordRowMapper
import bg.taxfiller.accounting.model.Caller
import bg.taxfiller.accounting.model.MissingItem
import bg.taxfiller.accounting.model.RecordTypes
import bg.taxfiller.accounting.model.Stored
import bg.taxfiller.accounting.model.corporate.ClosedYear
import bg.taxfiller.accounting.model.corporate.CorporateInputs
import bg.taxfiller.accounting.model.corporate.CorporateMissing
import bg.taxfiller.accounting.model.corporate.CorporateYear
import bg.taxfiller.accounting.model.month.MonthStatus
import bg.taxfiller.accounting.repository.corporate.CorporateSnapshotStore
import bg.taxfiller.accounting.repository.corporate.CorporateYearStore
import bg.taxfiller.accounting.service.RecordSupport
import java.util.UUID

/** Entered again, so what was computed is out of date. */
internal fun CorporateYear.entered(inputs: CorporateInputs) = copy(inputs = inputs, computed = computed?.copy(stale = true))

/**
 * Carries the registers of a company from one tax year to the next. Only a close speaks: a year that is open says nothing
 * to the next one. In the caller's transaction.
 */
class CorporateCarry(
    private val years: CorporateYearStore,
    private val snapshots: CorporateSnapshotStore,
    private val rows: RecordRowMapper<CorporateYear>,
    private val support: RecordSupport,
) {
    /** What a new [taxYear] of the entity starts with. */
    fun opening(
        firmId: UUID,
        entityId: UUID,
        taxYear: Int,
    ): CorporateInputs {
        val before = closedYear(firmId, entityId, taxYear - 1) ?: return CorporateInputs()
        return CorporateRegisters.after(taxYear - 1, before).into(CorporateInputs(entityKind = before.inputs.entityKind))
    }

    /** The registers the year before [year] was last closed with; null while it is open, or not there. */
    fun before(year: Stored<CorporateYear>): CorporateRegisters? {
        val last = year.data.taxYear - 1
        return closedYear(year.firmId, year.entityId, last)?.let { CorporateRegisters.after(last, it) }
    }

    /** What to look at in the opening figures of [year]; nothing here stops it from being checked. */
    fun remarks(year: Stored<CorporateYear>): List<MissingItem> {
        val before = years.ofYear(year.firmId, year.entityId, year.data.taxYear - 1) ?: return emptyList()
        val registers = before(year)
        return listOfNotNull(
            MissingItem(CorporateMissing.PREVIOUS_YEAR_OPEN, blocking = false).takeIf { before.status !in MonthStatus.DONE },
            MissingItem(CorporateMissing.OPENING_DIFFERS, blocking = false).takeIf { registers?.openIn(year.data.inputs) == false },
        )
    }

    /**
     * Hands the registers of [closed], the close of [year] about to be kept, to the next year when that one is open and
     * still opens with what the last close gave it (or with nothing). Figures a person changed stay as they are.
     */
    fun forward(
        caller: Caller,
        year: Stored<CorporateYear>,
        closed: ClosedYear,
    ) {
        val taxYear = year.data.taxYear
        val next = years.ofYear(year.firmId, year.entityId, taxYear + 1)?.let { years.lock(year.firmId, it.id) } ?: return
        val record = rows.toModel(next)
        if (record.status != MonthStatus.OPEN) return
        val last = snapshots.ofYear(year.firmId, year.id).firstOrNull()?.let { CorporateRegisters.after(taxYear, it.content) }
        val given = last ?: CorporateRegisters(emptyList(), emptyList(), emptyList())
        if (!given.wholeIn(record.data.inputs)) return
        val inputs = CorporateRegisters.after(taxYear, closed).into(record.data.inputs)
        if (inputs == record.data.inputs) return
        val updated = record.copy(version = record.version + 1, updatedAt = support.now(), data = record.data.entered(inputs))
        years.update(rows.toRow(updated))
        support.history(RecordTypes.CORPORATE_YEAR, updated, support.edited(caller, CorporateYearService.REGISTERS))
    }

    private fun closedYear(
        firmId: UUID,
        entityId: UUID,
        taxYear: Int,
    ): ClosedYear? =
        years
            .ofYear(firmId, entityId, taxYear)
            ?.takeIf { it.status in MonthStatus.DONE }
            ?.let { snapshots.ofYear(firmId, it.id).firstOrNull()?.content }
}
