package bg.taxfiller.filing.service

import bg.taxfiller.filing.model.FieldCounts
import bg.taxfiller.filing.model.Identifiers
import bg.taxfiller.filing.model.InvalidFieldValue
import com.fasterxml.jackson.databind.JsonNode

/** Counts proposed fields against the confirmed ones; neither the values nor the keys leave this object. */
object FieldCorrections {
    /**
     * Fields count when either side has a value: the scanner proposed one, or the user confirmed one.
     * A field is corrected when both sides differ, which includes a value the user added or removed.
     * Proposed values are normalised by their type first, so "12345.6" and "12345.60" are the same.
     */
    fun count(
        proposed: JsonNode,
        confirmed: Map<String, Any>,
        identifiers: Identifiers,
    ): FieldCounts {
        val before = proposedValues(proposed, identifiers)
        val keys = before.keys + confirmed.keys
        val corrected = keys.count { before[it] != confirmed[it] }
        return FieldCounts(keys.size, corrected)
    }

    private fun proposedValues(
        proposed: JsonNode,
        identifiers: Identifiers,
    ): Map<String, Any> {
        val out = LinkedHashMap<String, Any>()
        proposed.forEach { f ->
            val key = f["key"]?.asText() ?: return@forEach
            val raw = f["value"]?.takeIf { !it.isNull }?.let { if (it.isNumber) it.numberValue() else it.asText() }
            if (FieldValues.isBlank(raw)) return@forEach
            out[key] = normalised(f["type"]?.asText(), raw!!, identifiers)
        }
        return out
    }

    private fun normalised(
        type: String?,
        raw: Any,
        identifiers: Identifiers,
    ): Any =
        try {
            if (type == null) raw else FieldValues.normalize(type, raw, identifiers)
        } catch (_: InvalidFieldValue) {
            raw
        }
}
