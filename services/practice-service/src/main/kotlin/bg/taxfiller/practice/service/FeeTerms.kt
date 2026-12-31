package bg.taxfiller.practice.service

import bg.taxfiller.common.CurrencyCalendar
import bg.taxfiller.practice.model.Caller
import bg.taxfiller.practice.model.FeatureFlags
import bg.taxfiller.practice.model.ValidationFailedException
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.node.ObjectNode
import java.math.BigDecimal
import java.time.LocalDate

/**
 * How a fee is charged, on an engagement and on a proposal line (TX04). `fee` stays what an invoice line takes: the price
 * of one employee or return, the agreed band's fee, or the fixed part (0.00 when there is none) of a percentage.
 */
object FeeTerms {
    const val FEE_UNIT = "feeUnit"
    const val MINIMUM_FEE = "minimumFee"
    const val PERCENT = "percent"
    const val PERCENT_OF = "percentOf"
    const val DOCUMENT_BANDS = "documentBands"
    const val UP_TO = "upTo"
    const val FEE = "fee"
    const val PERCENTAGE = "percentage"
    const val PER_DOCUMENT_BAND = "per_document_band"
    private const val PER_HOUR = "per_hour"
    private const val AMOUNT = "amount"
    private const val CURRENCY = "currency"

    /** The units that come with `firm.service_catalogue`. */
    val WIDER = setOf(PER_DOCUMENT_BAND, "per_employee", "per_return", PERCENTAGE)

    /** The units whose `fee` is multiplied by something nobody knows yet, so a sum of lines would say nothing. */
    private val VARIABLE = setOf(PER_HOUR, "per_employee", "per_return", PERCENTAGE)
    private val FIELDS = listOf(FEE_UNIT, MINIMUM_FEE, PERCENT, PERCENT_OF, DOCUMENT_BANDS)

    /** Whether the price of [line] depends on a quantity nobody knows yet. */
    fun isVariable(line: JsonNode): Boolean = unitOf(line) in VARIABLE

    /** Whether a minimum may stand beside the unit: only where the sum depends on a quantity. */
    fun takesMinimum(unit: String): Boolean = unit in WIDER || unit == PER_HOUR

    /** The sum of the [lines]' fees, or null when a line's fee is per hour, employee, return or a percentage, or currencies differ. */
    fun total(
        lines: Iterable<JsonNode>,
        node: ObjectNode,
    ): ObjectNode? = if (lines.any { unitOf(it) in VARIABLE }) null else totalOf(lines.map { it.path(FEE) }, node)

    /** Copies the terms beside the fee from [source] to [target]; a [source] without them changes nothing. */
    fun copy(
        source: JsonNode,
        target: ObjectNode,
    ) = FIELDS.filter { source.path(it).isValueNode || source.path(it).isContainerNode }.forEach { name ->
        if (!source.path(name).isNull) target.set<ObjectNode>(name, source.path(name).deepCopy())
    }

    /**
     * The wider terms of [engagement] on the [line] that renews it, with the bands and the minimum changed by [percent] as
     * the fee is; a percentage of a value stays, the value moves by itself. An engagement in an older unit changes nothing.
     */
    fun renew(
        engagement: JsonNode,
        line: ObjectNode,
        percent: BigDecimal,
    ) {
        if (unitOf(engagement) !in WIDER) return
        copy(engagement, line)
        (listOf(line.path(MINIMUM_FEE)) + line.path(DOCUMENT_BANDS).map { it.path(FEE) }).filterIsInstance<ObjectNode>().forEach {
            it.put(AMOUNT, RenewalFees.changed(BigDecimal(it.path(AMOUNT).asText()), percent).toPlainString())
        }
    }

    /** The terms as the text a client signs, after the fee; empty for a line without any (older proposals keep their hash). */
    fun signedText(line: JsonNode): List<String> {
        if (FIELDS.none { line.hasNonNull(it) }) return emptyList()
        val bands = line.path(DOCUMENT_BANDS).joinToString(",") { "${it.path(UP_TO).asText("")}=${money(it.path(FEE))}" }
        return listOf(unitOf(line).orEmpty(), money(line.path(MINIMUM_FEE)), text(line, PERCENT), text(line, PERCENT_OF), bands)
    }

    fun unitOf(data: JsonNode): String? = data.path(FEE_UNIT).takeIf { it.isTextual }?.asText()

    private fun text(
        node: JsonNode,
        field: String,
    ): String = node.path(field).asText("")

    private fun money(node: JsonNode): String = if (node.isObject) "${text(node, AMOUNT)} ${text(node, CURRENCY)}" else ""
}

/**
 * Checks the fee and its terms together: the currency of the year the work starts for every amount, a percentage above 0
 * and at most 100 only (and always) for `percentage`, ascending document bands only (and always) for
 * `per_document_band`, a minimum only where the sum depends on a quantity. The wider units need `firm.service_catalogue`
 * for the firm (400 `not_available`); a record that has one keeps it after the flag is switched off.
 */
class FeeTermsRules(
    private val flags: FeatureFlags,
    private val currencies: CurrencyCalendar,
) {
    /** [prefix] is the field path before the fee (`lines[0].`), [before] the terms the record had. */
    fun check(
        caller: Caller,
        data: JsonNode,
        before: JsonNode?,
        date: LocalDate?,
        prefix: String = "",
    ) {
        requireCurrencyOfYear(data.path(FeeTerms.FEE), date, prefix + FeeTerms.FEE, currencies)
        val unit = FeeTerms.unitOf(data).orEmpty()
        if (unit in FeeTerms.WIDER && before?.let(FeeTerms::unitOf) != unit && !available(caller)) {
            throw ValidationFailedException(prefix + FeeTerms.FEE_UNIT, "not_available")
        }
        checkMinimum(data, unit, date, prefix)
        checkPercent(data, unit, prefix)
        checkBands(data, unit, date, prefix)
    }

    private fun available(caller: Caller) =
        flags.enabled(FeatureFlags.SERVICE_CATALOGUE, caller.firmId.toString(), caller.principal.wsRoles)

    private fun checkMinimum(
        data: JsonNode,
        unit: String,
        date: LocalDate?,
        prefix: String,
    ) {
        if (!data.hasNonNull(FeeTerms.MINIMUM_FEE)) return
        val field = prefix + FeeTerms.MINIMUM_FEE
        if (!FeeTerms.takesMinimum(unit)) throw ValidationFailedException(field, UNEXPECTED)
        requireCurrencyOfYear(data.path(FeeTerms.MINIMUM_FEE), date, field, currencies)
        requireNotNegative(data.path(FeeTerms.MINIMUM_FEE), field)
    }

    private fun checkPercent(
        data: JsonNode,
        unit: String,
        prefix: String,
    ) {
        val wanted = unit == FeeTerms.PERCENTAGE
        if (!wanted) {
            listOf(FeeTerms.PERCENT, FeeTerms.PERCENT_OF).firstOrNull { data.hasNonNull(it) }?.let {
                throw ValidationFailedException(prefix + it, UNEXPECTED)
            }
            return
        }
        if (!data.hasNonNull(FeeTerms.PERCENT)) throw ValidationFailedException(prefix + FeeTerms.PERCENT, REQUIRED)
        val percent = BigDecimal(data.path(FeeTerms.PERCENT).asText())
        if (percent <= BigDecimal.ZERO || percent > MAX_PERCENT) throw ValidationFailedException(prefix + FeeTerms.PERCENT, "out_of_range")
    }

    private fun checkBands(
        data: JsonNode,
        unit: String,
        date: LocalDate?,
        prefix: String,
    ) {
        val field = prefix + FeeTerms.DOCUMENT_BANDS
        val bands = data.path(FeeTerms.DOCUMENT_BANDS).toList()
        val wanted = unit == FeeTerms.PER_DOCUMENT_BAND
        if (wanted && bands.isEmpty()) throw ValidationFailedException(field, REQUIRED)
        if (!wanted && bands.isNotEmpty()) throw ValidationFailedException(field, UNEXPECTED)
        var last = 0
        bands.forEachIndexed { i, band ->
            val upTo = band.path(FeeTerms.UP_TO).takeIf { it.isInt }?.asInt()
            if (upTo == null && i < bands.lastIndex) throw ValidationFailedException("$field[$i].${FeeTerms.UP_TO}", REQUIRED)
            if (upTo != null && upTo <= last) throw ValidationFailedException("$field[$i].${FeeTerms.UP_TO}", "not_ascending")
            last = upTo ?: last
            requireCurrencyOfYear(band.path(FeeTerms.FEE), date, "$field[$i].${FeeTerms.FEE}", currencies)
            requireNotNegative(band.path(FeeTerms.FEE), "$field[$i].${FeeTerms.FEE}")
        }
    }

    private fun requireNotNegative(
        money: JsonNode,
        field: String,
    ) {
        if (BigDecimal(money.path("amount").asText("0")).signum() < 0) throw ValidationFailedException("$field.amount", "out_of_range")
    }

    private companion object {
        const val REQUIRED = "required"
        const val UNEXPECTED = "unexpected"
        val MAX_PERCENT = BigDecimal(100)
    }
}
