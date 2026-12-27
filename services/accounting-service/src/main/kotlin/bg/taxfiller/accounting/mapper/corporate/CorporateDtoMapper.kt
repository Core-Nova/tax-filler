package bg.taxfiller.accounting.mapper.corporate

import bg.taxfiller.accounting.dto.corporate.CorporateSnapshot
import bg.taxfiller.accounting.dto.corporate.CorporateSnapshotDetail
import bg.taxfiller.accounting.dto.corporate.CorporateYearData
import bg.taxfiller.accounting.dto.corporate.CorporateYearView
import bg.taxfiller.accounting.mapper.RequestMapper
import bg.taxfiller.accounting.model.RecordView
import bg.taxfiller.accounting.model.Stored
import bg.taxfiller.accounting.model.corporate.CorporateYear
import bg.taxfiller.accounting.model.corporate.YearSnapshot
import bg.taxfiller.records.RecordEnvelope
import bg.taxfiller.accounting.model.corporate.CorporateYearView as ViewModel

/** Company tax years as they go over HTTP. */
class CorporateDtoMapper(
    private val requests: RequestMapper,
) {
    fun year(view: RecordView<CorporateYear>): RecordEnvelope<CorporateYearData> = requests.envelope(view, data(view.record))

    fun view(view: ViewModel): CorporateYearView = CorporateYearView(year(view.year), view.missing, view.result, view.snapshotRevision)

    fun snapshot(close: YearSnapshot): CorporateSnapshot =
        CorporateSnapshot(
            revision = close.revision,
            packVersion = close.packVersion,
            packChecksum = close.packChecksum,
            currency = close.currency,
            totalDue = close.content.result.result.summary.totalDue,
            checksum = close.checksum,
            closedAt = close.closedAt,
            closedBy = close.closedBy,
        )

    fun detail(close: YearSnapshot): CorporateSnapshotDetail =
        CorporateSnapshotDetail(snapshot(close), close.content.inputs, close.content.result)

    private fun data(record: Stored<CorporateYear>): CorporateYearData {
        val year = record.data
        val inputs = year.inputs
        return CorporateYearData(
            entityId = record.entityId,
            clientId = record.clientId,
            taxYear = year.taxYear,
            entityKind = inputs.entityKind,
            statements = inputs.statements,
            adjustments = inputs.adjustments,
            assets = inputs.assets,
            otherDepreciation = inputs.otherDepreciation,
            donations = inputs.donations,
            interest = inputs.interest,
            losses = inputs.losses,
            openDifferences = inputs.openDifferences,
            expenseTax = inputs.expenseTax,
            advances = inputs.advances,
            relief = inputs.relief,
            computed = year.computed,
            checked = year.steps.checked,
            approved = year.steps.approved,
            closed = year.steps.closed,
            filed = year.steps.filed,
            reopenReason = year.steps.reopenReason,
            closes = year.steps.closes,
            filedBefore = year.steps.filedBefore,
        )
    }
}
