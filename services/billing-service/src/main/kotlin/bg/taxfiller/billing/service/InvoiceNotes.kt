package bg.taxfiller.billing.service

import bg.taxfiller.billing.model.Caller
import bg.taxfiller.billing.model.CreditPart
import bg.taxfiller.billing.model.CreditPlan
import bg.taxfiller.billing.model.InvoiceKind
import bg.taxfiller.billing.model.InvoiceMath
import bg.taxfiller.billing.model.StoredRecord
import bg.taxfiller.records.HistoryKind
import bg.taxfiller.records.HistoryLine
import bg.taxfiller.records.RecordRef
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.node.ArrayNode
import com.fasterxml.jackson.databind.node.ObjectNode
import java.math.BigDecimal
import java.time.Clock
import java.util.UUID

/** A note about to be issued: its id, why (`reason`) and what the request states besides. */
data class NoteOrder(
    val id: UUID,
    val reason: String,
    val input: IssueInput,
)

/**
 * Makes and stores credit and debit notes (ЗДДС чл. 115 `[verify]`): issued at once, numbered in the invoices' series,
 * with the reason and the number and date of the invoice they change (`invoiceRef`; a credit note of a debit note names
 * the same invoice). A credit note holds the credited part of each line with negative amounts. Made in the document's
 * currency and put in the one of today by [InvoiceIssuing], which keeps the figures of the document's currency.
 */
class InvoiceNotes(
    private val store: RecordStore,
    private val issuing: InvoiceIssuing,
    private val json: ObjectMapper,
    private val clock: Clock,
) {
    /** The credit note of [plan] to [document] (an invoice or a debit note). */
    fun credit(
        caller: Caller,
        document: StoredRecord,
        plan: CreditPlan,
        order: NoteOrder,
    ): StoredRecord {
        val data = base(document, InvoiceKind.KIND_CREDIT_NOTE, order)
        data.put(InvoiceKind.CREDIT_OF, document.id.toString())
        data.put(InvoiceKind.CREDIT_REASON, order.reason)
        data.set<ArrayNode>(InvoiceKind.LINES, json.createArrayNode().addAll(plan.parts.map(::creditLine)))
        data.putMoney(InvoiceKind.NET, plan.parts.sumOf { it.net }.negate())
        data.putMoney(InvoiceKind.VAT, plan.parts.sumOf { it.vat }.negate())
        data.putMoney(InvoiceKind.TOTAL, plan.total.negate())
        return stored(caller, document, order.id, issuing.note(caller, data, document.data, order.input))
    }

    /** The debit note to [invoice] with the lines and sums [priced] (in the invoice's currency); nothing is paid on it yet. */
    fun debit(
        caller: Caller,
        invoice: StoredRecord,
        priced: ObjectNode,
        order: NoteOrder,
    ): StoredRecord {
        val data = base(invoice, InvoiceKind.KIND_DEBIT_NOTE, order)
        data.setAll<ObjectNode>(priced)
        data.put(InvoiceKind.DEBIT_OF, invoice.id.toString())
        val issued = issuing.note(caller, data, invoice.data, order.input)
        issued.putMoney(InvoiceKind.PAID_AMOUNT, BigDecimal.ZERO)
        return stored(caller, invoice, order.id, issued)
    }

    private fun base(
        document: StoredRecord,
        kind: String,
        order: NoteOrder,
    ): ObjectNode {
        val data = json.createObjectNode().put(InvoiceKind.KIND, kind)
        KEPT.forEach { field -> document.data.get(field)?.let { data.replace(field, it.deepCopy<JsonNode>()) } }
        data.put(InvoiceKind.NOTE_REASON, order.reason)
        data.replace(InvoiceKind.INVOICE_REF, document.data.get(InvoiceKind.INVOICE_REF)?.deepCopy<JsonNode>() ?: referenceTo(document))
        return data
    }

    private fun referenceTo(invoice: StoredRecord): ObjectNode {
        val reference = json.createObjectNode().put(INVOICE_ID, invoice.id.toString())
        listOf(InvoiceKind.NUMBER, InvoiceKind.ISSUE_DATE).forEach { field -> reference.replace(field, invoice.data.get(field)) }
        return reference
    }

    /** The credited [part] of a line with negative amounts: the line as it was when it is all of it, else one unit of the part. */
    private fun creditLine(part: CreditPart): ObjectNode {
        val line = (part.line as ObjectNode).deepCopy()
        val price = if (part.whole) decimalIn(line, InvoiceLines.UNIT_PRICE) else part.net
        line.remove(InvoiceKind.ORIGINAL)
        if (!part.whole) line.put(InvoiceLines.QUANTITY, "1")
        line.put(InvoiceLines.CREDITED_LINE_ID, line.path(InvoiceLines.ID).asText())
        line.put(InvoiceLines.ID, UUID.randomUUID().toString())
        line.put(InvoiceLines.UNIT_PRICE, price.negate().toPlainString())
        line.put(InvoiceLines.NET, InvoiceMath.text(part.net.negate()))
        line.put(InvoiceLines.VAT, InvoiceMath.text(part.vat.negate()))
        line.put(InvoiceLines.TOTAL, InvoiceMath.text(part.total.negate()))
        return line
    }

    private fun stored(
        caller: Caller,
        document: StoredRecord,
        id: UUID,
        data: ObjectNode,
    ): StoredRecord {
        val now = clock.instant()
        val note = StoredRecord(id, document.firmId, document.clientId, 1, InvoiceKind.ISSUED, data, now, now)
        store.writer.insert(InvoiceKind.table, store.rows.toRow(note))
        store.activity.add(RecordRef(document.firmId, InvoiceKind.type, id), HistoryLine(now, caller.actorId, HistoryKind.CREATED))
        return note
    }

    private companion object {
        const val INVOICE_ID = "invoiceId"

        /** What a note takes over from the document it changes. */
        val KEPT = listOf(InvoiceKind.CLIENT_ID, InvoiceKind.ENTITY_ID, InvoiceKind.PERIOD, InvoiceKind.CURRENCY)
    }
}
