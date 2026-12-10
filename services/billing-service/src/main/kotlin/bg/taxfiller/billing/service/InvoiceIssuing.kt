package bg.taxfiller.billing.service

import bg.taxfiller.billing.model.Caller
import bg.taxfiller.billing.model.FirmSettings
import bg.taxfiller.billing.model.InvoiceKind
import bg.taxfiller.billing.model.InvoiceMath
import bg.taxfiller.billing.model.StoredRecord
import bg.taxfiller.billing.repository.InvoiceNumberSeries
import bg.taxfiller.records.HistoryKind
import bg.taxfiller.records.HistoryLine
import bg.taxfiller.records.RecordRef
import com.fasterxml.jackson.databind.node.ObjectNode
import java.math.BigDecimal
import java.time.Clock
import java.time.LocalDate
import java.time.ZoneId
import java.util.UUID

/**
 * Numbers and dates of issued documents, and the credit note of a credited invoice. Numbers come from the firm's one
 * series for invoices and credit notes (10 digits, sequential, no gaps `[verify]` against ЗДДС чл. 114 and its rules),
 * taken in the transaction of the issue. Dates are Europe/Sofia days. A credit note repeats the invoice's lines with
 * negative amounts `[verify]`, names the invoice (`creditOf`) and is issued at once; the invoice keeps its own number.
 */
class InvoiceIssuing(
    private val store: RecordStore,
    private val numbers: InvoiceNumberSeries,
    private val settings: FirmSettings,
    private val clock: Clock,
) {
    /**
     * [data] of a draft as issued by [caller]: its number, issue date, tax event date and due date (unless set, the
     * firm's payment term from today).
     */
    fun issued(
        caller: Caller,
        data: ObjectNode,
    ): ObjectNode {
        val today = today()
        return data.deepCopy().apply {
            put(InvoiceKind.NUMBER, numberFor(caller))
            put(InvoiceKind.ISSUE_DATE, today.toString())
            if (!has(InvoiceKind.TAX_EVENT_DATE)) put(InvoiceKind.TAX_EVENT_DATE, today.toString())
            if (!has(InvoiceKind.DUE_DATE)) {
                put(InvoiceKind.DUE_DATE, today.plusDays(settings.of(caller.firmId).paymentTermDays.toLong()).toString())
            }
            put(InvoiceKind.ISSUED_BY, caller.sub)
        }
    }

    /** Makes and stores the issued credit note of [invoice] (its id is the invoice's `creditedBy`). */
    fun creditNote(
        caller: Caller,
        invoice: StoredRecord,
    ): StoredRecord {
        val id = uuidIn(invoice.data, InvoiceKind.CREDITED_BY) ?: error("a credited invoice names its credit note")
        val data = invoice.data.deepCopy()
        data.remove(
            listOf(
                InvoiceKind.CREDITED_BY,
                InvoiceKind.DUE_DATE,
                InvoiceKind.TAX_EVENT_DATE,
                InvoiceKind.NOTE,
                InvoiceKind.PAID_AMOUNT,
                InvoiceKind.PAID_ON,
            ),
        )
        data.put(InvoiceKind.KIND, InvoiceKind.KIND_CREDIT_NOTE)
        data.put(InvoiceKind.CREDIT_OF, invoice.id.toString())
        data.path(InvoiceKind.LINES).filterIsInstance<ObjectNode>().forEach { negate(it, LINE_AMOUNTS, keepId = false) }
        listOf(InvoiceKind.NET, InvoiceKind.VAT, InvoiceKind.TOTAL)
            .mapNotNull { data.get(it) as? ObjectNode }
            .forEach { negate(it, listOf(AMOUNT), keepId = true) }
        val now = clock.instant()
        val note =
            StoredRecord(id, invoice.firmId, invoice.clientId, 1, InvoiceKind.ISSUED, issued(caller, data), now, now)
        store.writer.insert(InvoiceKind.table, store.rows.toRow(note))
        store.activity.add(RecordRef(caller.firmId, InvoiceKind.type, id), HistoryLine(now, caller.actorId, HistoryKind.CREATED))
        return note
    }

    private fun numberFor(caller: Caller): String = String.format(NUMBER_FORMAT, numbers.next(caller.firmId))

    private fun today(): LocalDate = LocalDate.now(clock.withZone(SOFIA))

    /** [fields] of [node] negated (`120.00` → `-120.00`); a line also gets a new id. */
    private fun negate(
        node: ObjectNode,
        fields: List<String>,
        keepId: Boolean,
    ) {
        fields
            .filter { node.path(it).isTextual }
            .forEach { node.put(it, InvoiceMath.text(BigDecimal(node.path(it).asText()).negate())) }
        if (!keepId) node.put(InvoiceLines.ID, UUID.randomUUID().toString())
    }

    private companion object {
        val SOFIA: ZoneId = ZoneId.of("Europe/Sofia")
        const val NUMBER_FORMAT = "%010d"
        const val AMOUNT = "amount"
        val LINE_AMOUNTS = listOf(InvoiceLines.UNIT_PRICE, InvoiceLines.NET, InvoiceLines.VAT, InvoiceLines.TOTAL)
    }
}
