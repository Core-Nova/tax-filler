package bg.taxfiller.billing.service

import bg.taxfiller.billing.model.InvoiceKind
import bg.taxfiller.billing.model.InvoiceMath
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.node.ObjectNode
import java.math.BigDecimal
import java.time.LocalDate

// Reading and writing the decimal strings and dates of an invoice's stored data in one place.

/** The decimal text in [field] of [node], zero when it is missing. */
internal fun decimalIn(
    node: JsonNode,
    field: String,
): BigDecimal = node.path(field).takeIf { it.isTextual }?.let { BigDecimal(it.asText()) } ?: BigDecimal.ZERO

/** The amount of the `Money` in [field] of [data], zero when it is missing. */
internal fun amountIn(
    data: JsonNode,
    field: String,
): BigDecimal = decimalIn(data.path(field), InvoiceLines.AMOUNT)

/** The date in [field] of [data], or null when it is missing or not one. */
internal fun dateIn(
    data: JsonNode,
    field: String,
): LocalDate? = data.path(field).takeIf { it.isTextual }?.let { runCatching { LocalDate.parse(it.asText()) }.getOrNull() }

/** Writes [amount] in the currency of [this] invoice as the contract's `Money`. */
internal fun ObjectNode.putMoney(
    field: String,
    amount: BigDecimal,
) {
    val currency = path(InvoiceKind.CURRENCY).asText()
    putObject(field).put(InvoiceLines.AMOUNT, InvoiceMath.text(amount)).put(InvoiceLines.CURRENCY, currency)
}

/** What is owed on the invoice [data] after its credit notes, in its currency. */
internal fun owedIn(data: JsonNode): BigDecimal = amountIn(data, InvoiceKind.TOTAL) - amountIn(data, InvoiceKind.CREDITED_AMOUNT)
