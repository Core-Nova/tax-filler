package bg.taxfiller.jurisdictions.bg.print

import bg.taxfiller.jurisdiction.PrintRequest
import bg.taxfiller.pdf.MoneyFormat
import bg.taxfiller.pdf.MoneyStyle
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import java.time.Instant

/**
 * One return being printed, as the layout code reads it: the stored [snapshot] as a JSON tree (the computation under
 * `computation`) and what identifies the preparation. Built from libs/jurisdiction's [PrintRequest]; never logged.
 */
internal data class PrintJob(
    val documentId: String,
    val caseVersion: Int,
    val taxYear: Int,
    val currency: String,
    val packVersion: String,
    val createdAt: Instant,
    val snapshotSha256: String,
    val creator: String,
    val snapshot: JsonNode,
    /** The same computation as plain maps, for the rules shared with [bg.taxfiller.jurisdictions.bg.BgFilingChannels]. */
    val computation: Map<String, Any?>,
) {
    companion object {
        private val mapper = ObjectMapper()

        @Suppress("UNCHECKED_CAST")
        fun of(request: PrintRequest): PrintJob =
            PrintJob(
                documentId = request.documentId,
                caseVersion = request.caseVersion,
                taxYear = request.jurisdiction.taxYear,
                currency = request.currency,
                packVersion = request.packVersion,
                createdAt = request.createdAt,
                snapshotSha256 = request.snapshotSha256,
                creator = request.creator,
                snapshot = tree(request.snapshot),
                computation = request.snapshot["computation"] as? Map<String, Any?> ?: emptyMap(),
            )

        /** A JSON tree of maps and lists as a Jackson tree (numbers and strings keep their exact form). */
        fun tree(value: Map<String, Any?>): JsonNode = mapper.valueToTree(value)
    }
}

/**
 * Bulgarian money layout on the forms: a space between thousands, a comma before the decimals, the currency after the
 * number (`12 345,50 €`, `лв.` for BGN). Only formatting: the digits are never rounded or changed.
 */
internal object BgMoney {
    private val format = MoneyFormat(MoneyStyle(group = " ", decimal = ",", symbols = mapOf("EUR" to "€", "BGN" to "лв.")))

    fun format(
        value: String,
        currency: String,
    ): String = format.format(value, currency)
}
