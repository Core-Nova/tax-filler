package bg.taxfiller.jurisdictions.bg

import bg.taxfiller.jurisdiction.DetailField
import bg.taxfiller.jurisdiction.DetailFieldType
import bg.taxfiller.jurisdiction.DetailsSchema
import bg.taxfiller.jurisdiction.FieldProblem
import bg.taxfiller.jurisdiction.IdentifierCheck
import bg.taxfiller.jurisdiction.IdentifierValidator
import java.time.LocalDate
import java.time.format.DateTimeParseException

/**
 * Checks the person's details against the pack's details schema (`details.yaml`, CY10): each value by its field's
 * type, identifiers by the Bulgarian schemes of their kind, choices, lengths and patterns, the fields required inside a
 * given group or list item, and the Bulgarian conditions the schema names (`requiredWhen: personal_id_not_egn`,
 * `validator: domestic_iban`). A top-level `required` is not checked here: it means "needed before the return is
 * finished" (a missing detail), so a partial save stays valid. Problems carry the path and a code, never the value.
 */
internal class SchemaDetailsCheck(
    private val identifiers: List<IdentifierValidator>,
) {
    fun problems(
        schema: DetailsSchema,
        details: Map<*, *>,
    ): List<FieldProblem> = group(schema.fields, details, "")

    private fun group(
        fields: List<DetailField>,
        values: Map<*, *>,
        prefix: String,
    ): List<FieldProblem> {
        val unknown = values.keys.map { it.toString() }.filter { key -> fields.none { it.key == key } }
        return unknown.map { FieldProblem(join(prefix, it), UNKNOWN) } +
            fields.flatMap { field(it, values, join(prefix, it.key), prefix.isNotEmpty()) }
    }

    private fun field(
        field: DetailField,
        siblings: Map<*, *>,
        path: String,
        nested: Boolean,
    ): List<FieldProblem> {
        val value = siblings[field.key]
        if (isBlank(value)) return listOfNotNull(missing(field, siblings, path, nested))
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
        return group(field.fields, values, path)
    }

    private fun list(
        field: DetailField,
        value: Any?,
        path: String,
    ): List<FieldProblem> {
        val items = value as? List<*> ?: return listOf(FieldProblem(path, "invalid_list"))
        val tooMany = field.maxItems?.takeIf { items.size > it }?.let { FieldProblem(path, "too_many_items") }
        return listOfNotNull(tooMany) +
            items.flatMapIndexed { i, item ->
                (item as? Map<*, *>)?.let { group(field.fields, it, "$path[$i]") } ?: listOf(FieldProblem("$path[$i]", "invalid_item"))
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

    /** The conditions of `requiredWhen` the Bulgarian adapter knows; `refund` is decided where the result is known. */
    private fun condition(
        name: String,
        siblings: Map<*, *>,
    ): Boolean =
        when (name) {
            PERSONAL_ID_NOT_EGN -> siblings[PERSONAL_ID]?.toString()?.let { !isValid("egn", it) } ?: false
            else -> false
        }

    private fun scalar(
        field: DetailField,
        value: Any?,
        path: String,
    ): FieldProblem? {
        val code =
            when (field.type) {
                DetailFieldType.BOOLEAN -> "invalid_boolean".takeIf { value !is Boolean }
                DetailFieldType.COUNT -> "invalid_count".takeIf { count(value) == null }
                DetailFieldType.MONEY -> "invalid_money".takeIf { !MONEY.matches(value.toString().trim()) }
                else -> if (value is String) text(field, value.trim()) else "invalid_${field.type.id}"
            }
        return code?.let { FieldProblem(path, it) }
    }

    /** The checks of a text value: length and pattern first, then by type. */
    private fun text(
        field: DetailField,
        value: String,
    ): String? {
        if (field.maxLength?.let { value.length > it } == true) return "too_long"
        if (field.pattern?.let { !Regex(it).matches(value) } == true) return "invalid_${field.key}"
        return when (field.type) {
            DetailFieldType.IDENTIFIER -> identifier(field, value)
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

    private fun count(value: Any?): Int? =
        when (value) {
            is Int -> value
            is String -> value.trim().toIntOrNull()
            else -> null
        }?.takeIf { it >= 0 }

    private fun isDate(value: String): Boolean =
        try {
            LocalDate.parse(value)
            true
        } catch (_: DateTimeParseException) {
            false
        }

    private fun isBlank(value: Any?): Boolean =
        when (value) {
            null -> true
            is String -> value.isBlank()
            is Map<*, *> -> value.isEmpty()
            is List<*> -> value.isEmpty()
            else -> false
        }

    private fun join(
        prefix: String,
        key: String,
    ): String = if (prefix.isEmpty()) key else "$prefix.$key"

    private companion object {
        const val UNKNOWN = "unknown_field"
        const val REQUIRED = "required"
        const val PERSONAL_ID = "personalId"
        const val PERSONAL_ID_NOT_EGN = "personal_id_not_egn"
        const val DOMESTIC_IBAN = "domestic_iban"
        const val COUNTRY = "BG"
        val MONEY = Regex("^-?[0-9]{1,13}(\\.[0-9]{1,2})?$")
        val EMAIL = Regex("^[^@\\s]{1,64}@[^@\\s]+\\.[^@\\s]+$")
    }
}
