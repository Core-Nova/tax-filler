package bg.taxfiller.billing.model

import com.fasterxml.jackson.databind.JsonNode
import java.math.BigDecimal
import java.util.UUID

/** How much of an invoice a credit note takes back, in the invoice's own currency. */
sealed interface CreditAsk {
    /** Everything not credited yet. */
    data object Rest : CreditAsk

    /** An amount with VAT, spread over the lines in their order (a discount agreed later). */
    data class Amount(
        val total: BigDecimal,
    ) : CreditAsk

    /** Named lines, whole or in part. */
    data class Lines(
        val lines: List<LineCredit>,
    ) : CreditAsk
}

/** Credit [net] of line [lineId] (without VAT); null: all that is left of the line. */
data class LineCredit(
    val lineId: UUID,
    val net: BigDecimal?,
)

/** What a credit note takes from one [line] of the invoice; [whole] when it is the entire line, credited for the first time. */
data class CreditPart(
    val line: JsonNode,
    val net: BigDecimal,
    val vat: BigDecimal,
    val whole: Boolean,
) {
    val total: BigDecimal get() = net + vat
}

/** The parts of a credit note, whether nothing is left to credit after it, and the lines whose extra work is billable again. */
data class CreditPlan(
    val parts: List<CreditPart>,
    val full: Boolean,
    val freedLines: Set<UUID>,
) {
    val total: BigDecimal get() = parts.fold(BigDecimal.ZERO) { sum, part -> sum + part.total }
}
