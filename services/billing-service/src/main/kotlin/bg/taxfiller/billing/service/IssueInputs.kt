package bg.taxfiller.billing.service

import bg.taxfiller.billing.model.InvoiceKind
import bg.taxfiller.billing.model.RecordDataShape
import bg.taxfiller.billing.model.ValidationFailedException
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.node.ObjectNode
import java.time.LocalDate

/** What a request to issue a document states besides the document itself: the tax event's date and the client's details. */
data class IssueInput(
    val taxEventDate: LocalDate? = null,
    val recipient: ObjectNode? = null,
)

/** Reads [IssueInput] from a transition's `input`: 400 `validation_failed` on a date or details not of the contract's shape. */
class IssueInputs(
    private val shape: RecordDataShape,
    private val json: ObjectMapper,
) {
    fun of(input: Map<String, Any?>): IssueInput =
        IssueInput(dateOf(input[InvoiceKind.TAX_EVENT_DATE]), recipientOf(input[InvoiceKind.RECIPIENT]))

    private fun dateOf(value: Any?): LocalDate? {
        if (value == null) return null
        return runCatching { LocalDate.parse(value.toString()) }.getOrNull()
            ?: throw ValidationFailedException("input.${InvoiceKind.TAX_EVENT_DATE}", "invalid")
    }

    private fun recipientOf(value: Any?): ObjectNode? {
        if (value == null) return null
        val holder = json.createObjectNode()
        holder.replace(InvoiceKind.RECIPIENT, json.valueToTree(value))
        return shape.normalise(InvoiceKind.type, holder).get(InvoiceKind.RECIPIENT) as? ObjectNode
    }
}
