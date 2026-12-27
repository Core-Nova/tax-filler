package bg.taxfiller.accounting.service.corporate

import bg.taxfiller.accounting.model.Caller
import bg.taxfiller.accounting.model.MissingItem
import bg.taxfiller.accounting.model.Stored
import bg.taxfiller.accounting.model.corporate.ClosedYear
import bg.taxfiller.accounting.model.corporate.CorporateMissing
import bg.taxfiller.accounting.model.corporate.CorporateResult
import bg.taxfiller.accounting.model.corporate.CorporateYear
import bg.taxfiller.accounting.model.corporate.CorporateYearView
import bg.taxfiller.accounting.model.corporate.YearSnapshot
import bg.taxfiller.accounting.model.month.MonthStatus
import bg.taxfiller.accounting.model.month.Step
import bg.taxfiller.accounting.repository.corporate.CorporateResultStore
import bg.taxfiller.accounting.repository.corporate.CorporateSnapshotStore
import bg.taxfiller.accounting.service.RecordSupport
import bg.taxfiller.accounting.service.month.sha256
import bg.taxfiller.web.NotFoundException
import com.fasterxml.jackson.databind.ObjectMapper
import java.util.UUID

/** What tax years were computed to and closed with; in the caller's transaction. */
class CorporateResults(
    private val results: CorporateResultStore,
    private val snapshots: CorporateSnapshotStore,
    private val json: ObjectMapper,
) {
    /** What the year was last computed to, or null. */
    fun current(year: Stored<CorporateYear>): CorporateResult? = results.find(year.firmId, year.id)

    fun put(
        year: Stored<CorporateYear>,
        result: CorporateResult,
    ) = results.put(year.firmId, year.id, result)

    /** Every close of the year, newest first. */
    fun closes(year: Stored<CorporateYear>): List<YearSnapshot> = snapshots.ofYear(year.firmId, year.id)

    /** Keeps [closed] as close [revision]: exactly what was checked and approved, never computed again. */
    fun close(
        year: Stored<CorporateYear>,
        revision: Int,
        closed: ClosedYear,
        step: Step,
    ) {
        val content = json.writeValueAsString(closed)
        val basis = closed.result.basis
        val snapshot =
            YearSnapshot(
                id = UUID.randomUUID(),
                yearId = year.id,
                revision = revision,
                packVersion = basis.packVersion,
                packChecksum = basis.packChecksum,
                currency = basis.currency,
                content = closed,
                checksum = sha256(content.toByteArray()),
                closedAt = step.at,
                closedBy = step.by,
            )
        snapshots.insert(year.firmId, snapshot, content)
    }
}

/** What the screen of a tax year shows, from what is stored: tax-engine is not asked. */
class CorporateYearReads(
    private val years: CorporateYearService,
    private val support: RecordSupport,
    private val results: CorporateResults,
    private val carry: CorporateCarry,
) {
    /** A closed year speaks through its last close, an open one through its last computation. */
    fun view(
        caller: Caller,
        id: UUID,
    ): CorporateYearView =
        support.transactions.inFirm(caller.firmId) {
            val year = years.read(caller, id)
            val close = if (year.status in MonthStatus.DONE) results.closes(year).firstOrNull() else null
            CorporateYearView(
                year = years.view(caller, year),
                missing = missing(year),
                result = close?.content?.result ?: results.current(year),
                snapshotRevision = close?.revision,
            )
        }

    private fun missing(year: Stored<CorporateYear>): List<MissingItem> {
        if (year.status in MonthStatus.DONE) return emptyList()
        val statements = MissingItem(CorporateMissing.STATEMENTS).takeIf { year.data.inputs.statements == null }
        return listOfNotNull(statements) + carry.remarks(year)
    }

    /** Every close of the year, newest first. */
    fun snapshots(
        caller: Caller,
        id: UUID,
    ): List<YearSnapshot> = support.transactions.inFirm(caller.firmId) { results.closes(years.read(caller, id)) }

    /** Close [revision] of the year, or 404. */
    fun snapshot(
        caller: Caller,
        id: UUID,
        revision: Int,
    ): YearSnapshot = snapshots(caller, id).firstOrNull { it.revision == revision } ?: throw NotFoundException()
}
