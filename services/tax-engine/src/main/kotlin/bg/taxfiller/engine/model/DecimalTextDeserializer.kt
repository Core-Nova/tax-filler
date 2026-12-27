package bg.taxfiller.engine.model

import com.fasterxml.jackson.core.JsonParser
import com.fasterxml.jackson.core.JsonToken
import com.fasterxml.jackson.databind.DeserializationContext
import com.fasterxml.jackson.databind.JsonDeserializer
import java.math.BigDecimal

/**
 * An amount sent to the engine (TX10): a decimal string with at most 2 places and 12 digits before the point, never a JSON
 * number (binary floating point is refused, as everywhere in the contract). Read with 2 places. The message of a refusal
 * never repeats the value.
 */
class DecimalTextDeserializer : JsonDeserializer<BigDecimal>() {
    override fun deserialize(
        parser: JsonParser,
        context: DeserializationContext,
    ): BigDecimal {
        val text = if (parser.currentToken() == JsonToken.VALUE_STRING) parser.text else ""
        if (!SHAPE.matches(text)) throw context.instantiationException(BigDecimal::class.java, "not a decimal string with at most 2 places")
        return BigDecimal(text).setScale(Amounts.SCALE)
    }

    private companion object {
        val SHAPE = Regex("^-?[0-9]{1,12}([.][0-9]{1,2})?$")
    }
}
