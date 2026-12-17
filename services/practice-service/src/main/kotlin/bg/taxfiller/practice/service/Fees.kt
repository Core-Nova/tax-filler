package bg.taxfiller.practice.service

import bg.taxfiller.common.CurrencyCalendar
import bg.taxfiller.practice.model.ValidationFailedException
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.node.ObjectNode
import java.math.BigDecimal
import java.time.LocalDate
import java.time.format.DateTimeParseException

/** The date in [data]'s [field] (ISO `2026-01-31`), or null when it is missing. */
internal fun dateIn(
    data: JsonNode,
    field: String,
): LocalDate? =
    data
        .path(field)
        .takeIf { it.isTextual }
        ?.let {
            try {
                LocalDate.parse(it.asText())
            } catch (_: DateTimeParseException) {
                null
            }
        }

/**
 * A fee is in the currency of the year it is for ([currencies], configured from the country's packs, CY06):
 * 400 `wrong_currency` on [field]`.currency` otherwise.
 */
internal fun requireCurrencyOfYear(
    fee: JsonNode,
    date: LocalDate?,
    field: String,
    currencies: CurrencyCalendar,
) {
    if (date == null || !fee.isObject) return
    if (fee.path(CURRENCY).asText() != currencies.currencyOf(date.year)) {
        throw ValidationFailedException("$field.$CURRENCY", "wrong_currency")
    }
}

/** The sum of [fees] as a `Money` object, or null when there are none or their currencies differ. */
internal fun totalOf(
    fees: List<JsonNode>,
    node: ObjectNode,
): ObjectNode? {
    val currencies = fees.map { it.path(CURRENCY).asText() }.toSet()
    if (fees.isEmpty() || currencies.size != 1) return null
    val sum = fees.fold(BigDecimal.ZERO) { acc, fee -> acc + BigDecimal(fee.path(AMOUNT).asText("0")) }
    return node.objectNode().put(AMOUNT, sum.setScale(2).toPlainString()).put(CURRENCY, currencies.first())
}

private const val CURRENCY = "currency"
private const val AMOUNT = "amount"
