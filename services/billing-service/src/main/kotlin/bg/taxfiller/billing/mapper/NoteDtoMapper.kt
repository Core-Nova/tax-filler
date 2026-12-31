package bg.taxfiller.billing.mapper

import bg.taxfiller.billing.dto.CreditNoteInput
import bg.taxfiller.billing.dto.DebitNoteInput
import bg.taxfiller.billing.dto.PartyData
import bg.taxfiller.billing.model.CreditAsk
import bg.taxfiller.billing.model.InvoiceKind
import bg.taxfiller.billing.model.LineCredit
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.node.ObjectNode
import java.math.BigDecimal
import java.time.LocalDate

/** Request bodies of credit and debit notes → what the service issues them from (validated bodies only). */
class NoteDtoMapper(
    private val json: ObjectMapper,
) {
    /** The part of the invoice a credit note asks for. */
    fun ask(body: CreditNoteInput): CreditAsk {
        val amount = body.amount
        val lines = body.lines
        return when {
            amount != null -> CreditAsk.Amount(BigDecimal(amount.amount))
            lines != null -> CreditAsk.Lines(lines.map { LineCredit(it.lineId!!, it.net?.let(::BigDecimal)) })
            else -> CreditAsk.Rest
        }
    }

    /** What the body states besides the figures, as a transition's `input`. */
    fun input(body: CreditNoteInput): Map<String, Any?> = input(body.reason, body.taxEventDate, body.recipient)

    fun input(body: DebitNoteInput): Map<String, Any?> = input(body.reason, body.taxEventDate, body.recipient)

    /** The lines and due date of a debit note. */
    fun lines(body: DebitNoteInput): ObjectNode {
        val data = json.createObjectNode()
        data.replace(InvoiceKind.LINES, json.valueToTree(body.lines.orEmpty()))
        body.dueDate?.let { data.put(InvoiceKind.DUE_DATE, it.toString()) }
        return data
    }

    private fun input(
        reason: String?,
        taxEventDate: LocalDate?,
        recipient: PartyData?,
    ): Map<String, Any?> =
        listOfNotNull(
            InvoiceKind.REASON to reason,
            taxEventDate?.let { InvoiceKind.TAX_EVENT_DATE to it.toString() },
            recipient?.let { InvoiceKind.RECIPIENT to it },
        ).toMap()
}
