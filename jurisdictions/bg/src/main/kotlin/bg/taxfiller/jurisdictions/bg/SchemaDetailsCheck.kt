package bg.taxfiller.jurisdictions.bg

import bg.taxfiller.jurisdiction.DetailField
import bg.taxfiller.jurisdiction.DetailFieldType
import bg.taxfiller.jurisdiction.DetailsSchema
import bg.taxfiller.jurisdiction.FieldProblem
import bg.taxfiller.jurisdiction.IdentifierCheck
import bg.taxfiller.jurisdiction.IdentifierKind
import bg.taxfiller.jurisdiction.IdentifierValidator
import java.time.LocalDate
import java.time.format.DateTimeParseException

/**
 * Checks the person's details against the pack's details schema (`details.yaml`, CY10): each value by its field's
 * type, identifiers by the Bulgarian schemes of their kind, names, choices, lengths and patterns, the fields required
 * inside a given group or list item, and the Bulgarian conditions the schema names (`requiredWhen: personal_id_not_egn`,
 * `validator: domestic_iban`). A top-level `required` is not checked here: it means "needed before the return is
 * finished" (a missing detail), so a partial save stays valid. A group whose values are all blank counts as not given.
 * Problems carry the path and the code the details API has always used ([BgDetailsCodes]), never the value.
 */
internal class SchemaDetailsCheck(
    private val identifiers: List<IdentifierValidator>,
) {
    fun problems(
        schema: DetailsSchema,
        details: Map<*, *>,
    ): List<FieldProblem> = group(null, schema.fields, details, "")

    private fun group(
        owner: DetailField?,
        fields: List<DetailField>,
        values: Map<*, *>,
        prefix: String,
    ): List<FieldProblem> {
        val unknown = values.filter { (key, value) -> !DetailValues.isBlank(value) && fields.none { it.key == key.toString() } }
        return unknown.keys.map { FieldProblem(join(prefix, it.toString()), BgDetailsCodes.unknown(owner)) } +
            fields.flatMap { field(it, values, join(prefix, it.key), prefix.isNotEmpty()) }
    }

    private fun field(
        field: DetailField,
        siblings: Map<*, *>,
        path: String,
        nested: Boolean,
    ): List<FieldProblem> {
        val value = siblings[field.key]
        if (DetailValues.isBlank(value)) return listOfNotNull(missing(field, siblings, path, nested))
        return when (field.type) {
            DetailFieldType.GROUP -> groupValue(field, value, path)
            DetailFieldType.LIST -> list(field, value, path)
            else -> listOfNotNull(scalar(field, value, path))
        }
    }

    private fun groupValue(
        field: DetailField,
        value: Any?,
        path: String,
    ): List<FieldProblem> {
        val values = value as? Map<*, *> ?: return listOf(FieldProblem(path, "invalid_group"))
        return group(field, field.fields, values, path)
    }

    /** A list over its limit is reported once, without checking its items. */
    private fun list(
        field: DetailField,
        value: Any?,
        path: String,
    ): List<FieldProblem> {
        val items = value as? List<*> ?: return listOf(FieldProblem(path, "invalid_list"))
        if (field.maxItems?.let { items.size > it } == true) return listOf(FieldProblem(path, BgDetailsCodes.of(field, TOO_MANY)))
        return items.flatMapIndexed { i, item ->
            (item as? Map<*, *>)?.let { group(field, field.fields, it, "$path[$i]") } ?: listOf(FieldProblem("$path[$i]", "invalid_item"))
        }
    }

    /** A blank field inside a given group or item that is required there, always or by a Bulgarian condition. */
    private fun missing(
        field: DetailField,
        siblings: Map<*, *>,
        path: String,
        nested: Boolean,
    ): FieldProblem? {
        if (!nested) return null
        val needed = field.required || field.requiredWhen?.let { condition(it, siblings) } == true
        return if (needed) FieldProblem(path, REQUIRED) else null
    }

    /**
     * The conditions of `requiredWhen` the Bulgarian adapter knows; `refund` is decided where the result is known.
     * `personal_id_not_egn`: the personal number next to it is valid and not an ЕГН (an ЛНЧ does not hold the birth date);
     * an invalid number is reported on its own.
     */
    private fun condition(
        name: String,
        siblings: Map<*, *>,
    ): Boolean {
        if (name != PERSONAL_ID_NOT_EGN) return false
        val id = siblings[PERSONAL_ID]?.toString() ?: return false
        val valid = identifiers.filter { it.kind == IdentifierKind.PERSONAL_ID }
        return valid.any { it.check(id) is IdentifierCheck.Valid } && !isValid(EGN, id)
    }

    private fun scalar(
        field: DetailField,
        value: Any?,
        path: String,
    ): FieldProblem? {
        val code =
            when (field.type) {
                DetailFieldType.BOOLEAN -> "invalid_boolean".takeIf { value !is Boolean }
                DetailFieldType.COUNT -> "invalid_count".takeIf { DetailValues.count(value) == null }
                DetailFieldType.MONEY -> "invalid_money".takeIf { !DetailValues.isMoney(value) }
                else -> if (value is String) text(field, value.trim()) else "invalid_${field.type.id}"
            }
        return code?.let { FieldProblem(path, BgDetailsCodes.of(field, it)) }
    }

    /** The checks of a text value: length and control characters, the pattern, then by type. */
    private fun text(
        field: DetailField,
        value: String,
    ): String? {
        if (field.maxLength?.let { value.length > it } == true || value.any { it.isISOControl() }) return TOO_LONG
        if (field.pattern?.let { !Regex(it).matches(value) } == true) return "invalid_${field.key}"
        return when (field.type) {
            DetailFieldType.IDENTIFIER -> identifier(field, value)
            DetailFieldType.NAME -> "invalid_name".takeIf { !NAME.matches(value) }
            DetailFieldType.DATE -> "invalid_date".takeIf { !isDate(value) }
            DetailFieldType.EMAIL -> "invalid_email".takeIf { !EMAIL.matches(value) }
            DetailFieldType.CHOICE -> "invalid_choice".takeIf { value !in field.options }
            else -> null
        }
    }

    private fun identifier(
        field: DetailField,
        value: String,
    ): String? {
        val kind = requireNotNull(field.identifier)
        val valid = identifiers.filter { it.kind == kind }.firstNotNullOfOrNull { it.check(value) as? IdentifierCheck.Valid }
        return when {
            valid == null -> "invalid_${kind.fieldType}"
            field.validator == DOMESTIC_IBAN && !valid.normalised.startsWith(COUNTRY) -> "iban_not_bulgarian"
            else -> null
        }
    }

    private fun isValid(
        scheme: String,
        value: String,
    ): Boolean = identifiers.any { it.scheme == scheme && it.check(value) is IdentifierCheck.Valid }

    private fun isDate(value: String): Boolean =
        try {
            LocalDate.parse(value)
            true
        } catch (_: DateTimeParseException) {
            false
        }

    private fun join(
        prefix: String,
        key: String,
    ): String = if (prefix.isEmpty()) key else "$prefix.$key"

    /** The generic codes [BgDetailsCodes] turns into the details API's. */
    companion object {
        /** Too long, or a control character in a text. */
        const val TOO_LONG = "too_long"

        /** A list over its `maxItems`. */
        const val TOO_MANY = "too_many_items"
        private const val REQUIRED = "required"
        private const val PERSONAL_ID = "personalId"
        private const val PERSONAL_ID_NOT_EGN = "personal_id_not_egn"
        private const val EGN = "egn"
        private const val DOMESTIC_IBAN = "domestic_iban"
        private const val COUNTRY = "BG"
        private val NAME = Regex("^\\p{L}[\\p{L} '.\\-]*$")
        private val EMAIL = Regex("^[^@\\s]{1,64}@[^@\\s]+\\.[^@\\s]+$")
    }
}

/** How the Bulgarian details read their values: blank, a count of people, an amount of money. */
internal object DetailValues {
    /** The largest count the details take (the limit of the list of children). */
    const val MAX_COUNT = 20
    private val MONEY = Regex("^[0-9]{1,13}(\\.[0-9]{1,2})?$")

    /** A whole number from 0 to [MAX_COUNT], as a number or a text; null for anything else. */
    fun count(value: Any?): Int? =
        when (value) {
            is Int -> value
            is Long -> value.takeIf { it in 0..MAX_COUNT }?.toInt()
            is String -> value.trim().toIntOrNull()
            else -> null
        }?.takeIf { it in 0..MAX_COUNT }

    /** A non-negative amount with at most two decimals, as a number or a text. */
    fun isMoney(value: Any?): Boolean =
        when (value) {
            is String -> MONEY.matches(value.trim())
            is Number -> value.toString().toBigDecimalOrNull()?.let { MONEY.matches(it.toPlainString()) } == true
            else -> false
        }

    /** Not given: null, blank text, an empty list, or a group whose values are all blank. */
    fun isBlank(value: Any?): Boolean =
        when (value) {
            null -> true
            is String -> value.isBlank()
            is Map<*, *> -> value.values.all { isBlank(it) }
            is List<*> -> value.isEmpty()
            else -> false
        }
}
