package bg.taxfiller.accounting.mapper.vat

import bg.taxfiller.accounting.dto.vat.VatEntryCreate
import bg.taxfiller.accounting.dto.vat.VatEntryData
import bg.taxfiller.accounting.dto.vat.VatLedgerSummary
import bg.taxfiller.accounting.dto.vat.VatMonthView
import bg.taxfiller.accounting.dto.vat.VatPeriodData
import bg.taxfiller.accounting.dto.vat.VatPostedDocument
import bg.taxfiller.accounting.dto.vat.VatPostingBody
import bg.taxfiller.accounting.dto.vat.VatSnapshot
import bg.taxfiller.accounting.mapper.RequestMapper
import bg.taxfiller.accounting.model.RecordView
import bg.taxfiller.accounting.model.ValidationFailedException
import bg.taxfiller.accounting.model.vat.EntryFields
import bg.taxfiller.accounting.model.vat.Ledger
import bg.taxfiller.accounting.model.vat.MonthView
import bg.taxfiller.accounting.model.vat.PostedDocument
import bg.taxfiller.accounting.model.vat.PostingRequest
import bg.taxfiller.accounting.model.vat.Snapshot
import bg.taxfiller.accounting.model.vat.SourceDocument
import bg.taxfiller.accounting.model.vat.VatEntry
import bg.taxfiller.accounting.model.vat.VatPeriod
import bg.taxfiller.records.RecordEnvelope

/** VAT months, entries and postings, model and wire. */
class VatDtoMapper(
    private val requests: RequestMapper,
) {
    fun period(view: RecordView<VatPeriod>): RecordEnvelope<VatPeriodData> {
        val record = view.record
        val data = record.data
        return requests.envelope(
            view,
            VatPeriodData(
                entityId = record.entityId,
                clientId = record.clientId,
                period = data.month.toString(),
                enteredCells = data.enteredCells,
                carriedCredit = data.carriedCredit,
                carriedCreditMonth = data.carriedCreditMonth,
                checked = data.checked,
                approved = data.approved,
                closed = data.closed,
                filed = data.filed,
                reopenReason = data.reopenReason,
                closes = data.closes,
                filedBefore = data.filedBefore,
            ),
        )
    }

    fun entry(view: RecordView<VatEntry>): RecordEnvelope<VatEntryData> {
        val record = view.record
        val data = record.data
        val fields = data.fields
        return requests.envelope(
            view,
            VatEntryData(
                periodId = data.periodId,
                entityId = record.entityId,
                clientId = record.clientId,
                ledger = fields.ledger,
                documentType = fields.documentType,
                documentNumber = fields.documentNumber,
                documentDate = fields.documentDate,
                taxEventDate = fields.taxEventDate,
                branch = fields.branch,
                partnerId = fields.partnerId,
                partnerName = fields.partnerName,
                subject = fields.subject,
                operationKind = fields.operationKind,
                expenseKind = fields.expenseKind,
                amounts = fields.amounts,
                acceptDuplicate = fields.acceptDuplicate,
                duplicates = data.duplicates,
                source = data.source,
                documentId = data.document?.id,
                documentVersion = data.document?.version,
                importId = data.importId,
                needsPerson = data.needsPerson,
                orderNo = data.orderNo,
                createdBy = data.createdBy,
            ),
        )
    }

    fun fields(body: VatEntryCreate): EntryFields =
        EntryFields(
            ledger = body.ledger!!,
            documentType = body.documentType!!,
            documentNumber = body.documentNumber.orEmpty(),
            documentDate = body.documentDate,
            taxEventDate = body.taxEventDate,
            branch = body.branch,
            partnerId = body.partnerId,
            partnerName = body.partnerName,
            subject = body.subject,
            operationKind = body.operationKind,
            expenseKind = body.expenseKind,
            amounts = body.amounts.orEmpty(),
            acceptDuplicate = body.acceptDuplicate ?: false,
        )

    /** The document the entry stands for: its id and the confirmed version come together or not at all. */
    fun document(body: VatEntryCreate): SourceDocument? {
        if (body.documentId == null && body.documentVersion == null) return null
        val id = body.documentId ?: throw ValidationFailedException("documentId", "required")
        return SourceDocument(id, body.documentVersion ?: throw ValidationFailedException("documentVersion", "required"))
    }

    fun posting(body: VatPostingBody): PostingRequest =
        PostingRequest(
            kind = body.kind!!,
            side = body.side!!,
            documentNumber = body.documentNumber!!,
            documentDate = body.documentDate!!,
            taxEventDate = body.taxEventDate,
            partner = body.partner!!,
            subject = body.subject,
            supply = body.supply,
            privateUse = body.privateUse ?: false,
            operationKind = body.operationKind,
            credit = body.credit,
            expenseKind = body.expenseKind,
            lines = body.lines!!,
            protocolNumber = body.protocolNumber,
            protocolDate = body.protocolDate,
        )

    fun posted(document: PostedDocument): VatPostedDocument =
        with(document.proposal) {
            VatPostedDocument(currency, packVersion, rows, protocolRequired, needsPerson, personReasons, document.entries.map(::entry))
        }

    fun view(view: MonthView): VatMonthView =
        VatMonthView(
            period = period(view.period),
            sales = summary(view, Ledger.SALES),
            purchases = summary(view, Ledger.PURCHASES),
            missing = view.missing,
            computed = view.computed,
            engineProblem = view.engineProblem,
            snapshotRevision = view.snapshotRevision,
        )

    private fun summary(
        view: MonthView,
        ledger: Ledger,
    ): VatLedgerSummary = view.ledgers.getValue(ledger).let { VatLedgerSummary(it.counts, it.duplicates, it.totals) }

    fun snapshot(snapshot: Snapshot): VatSnapshot =
        with(snapshot) { VatSnapshot(revision, packVersion, packChecksum, currency, checksum, closedAt, closedBy, files, result) }
}
