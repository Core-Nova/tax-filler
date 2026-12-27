package bg.taxfiller.engine.model

import bg.taxfiller.jurisdiction.LocalText
import com.fasterxml.jackson.core.JsonGenerator
import com.fasterxml.jackson.databind.JsonSerializer
import com.fasterxml.jackson.databind.SerializerProvider
import java.math.BigDecimal
import java.math.RoundingMode

/**
 * The engine's own amounts (the estimate band, response money). Two places, half-up: how every amount travels.
 * The rounding rules of a country's form live in its adapter (CY04).
 */
object Amounts {
    /** Places of an amount in a response. */
    const val SCALE = 2

    private val HUNDRED = BigDecimal(100)

    /** No money: 0.00. */
    val NONE: BigDecimal = BigDecimal.ZERO.setScale(SCALE)

    fun round(value: BigDecimal): BigDecimal = value.setScale(SCALE, RoundingMode.HALF_UP)

    /** [percent] of [base], full scale (not rounded). */
    fun percentOf(
        base: BigDecimal,
        percent: BigDecimal,
    ): BigDecimal = base.multiply(percent).divide(HUNDRED)

    /** How a percentage is written: no zeros at the end. */
    fun percentText(percent: BigDecimal): String = if (percent.signum() == 0) "0" else percent.stripTrailingZeros().toPlainString()
}

/** Money travels as a string with 2 decimals, never as a JSON number. */
class MoneySerializer : JsonSerializer<BigDecimal>() {
    override fun serialize(
        value: BigDecimal,
        gen: JsonGenerator,
        serializers: SerializerProvider,
    ) = gen.writeString(Amounts.round(value).toPlainString())
}

enum class Severity { ERROR, WARNING }

/** A problem found in a case (`/validate`), with its stable code, the refs it is about and its text. */
data class Issue(
    val severity: Severity,
    val code: String,
    val refs: List<String>,
    val text: LocalText,
)

enum class MissingKind { QUESTION, DOCUMENT, DETAIL }

/** One thing a case still needs (`/missing`): an unanswered question, a required document or a detail. */
data class Missing(
    val kind: MissingKind,
    val key: String,
    val reason: LocalText,
    val refs: List<String>,
)
