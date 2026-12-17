package bg.taxfiller.jurisdictions.bg

import bg.taxfiller.jurisdiction.DetailField
import bg.taxfiller.jurisdiction.DetailFieldType
import bg.taxfiller.jurisdiction.FieldProblem

/**
 * The error codes of the Bulgarian details API. They predate the details schema (filing-service's own validators until
 * CY11) and the clients show a message per code, so the schema checks' generic codes are turned into them here: a
 * personal number is `invalid_egn`, a residence `invalid_residence`, a text over its length `invalid_name`,
 * `invalid_address` or `invalid_text`, the children list over its limit `too_many_children`, an unknown computation
 * input `unknown_detail`. Every other code passes as it is.
 */
internal object BgDetailsCodes {
    private val CHOICE_CODES = mapOf("taxResidence" to "invalid_residence", "residence" to "invalid_residence", "role" to "invalid_role")
    private val ADDRESS_KEYS = setOf("address", "street")
    private const val CHILDREN = "children"
    private const val DETAILS = "details"

    /** The details API's code for the generic [code] of [field]. */
    fun of(
        field: DetailField,
        code: String,
    ): String =
        when (code) {
            "invalid_personal_id" -> "invalid_egn"
            "invalid_choice" -> CHOICE_CODES[field.key] ?: code
            SchemaDetailsCheck.TOO_MANY -> if (field.key == CHILDREN) "too_many_children" else code
            SchemaDetailsCheck.TOO_LONG -> tooLong(field)
            else -> code
        }

    /** The code of a key the schema does not know inside [owner] (null at the top level). */
    fun unknown(owner: DetailField?): String = if (owner?.key == DETAILS) "unknown_detail" else "unknown_field"

    private fun tooLong(field: DetailField): String =
        when {
            field.type == DetailFieldType.NAME -> "invalid_name"
            field.type == DetailFieldType.EMAIL -> "invalid_email"
            field.key in ADDRESS_KEYS -> "invalid_address"
            else -> "invalid_text"
        }
}

/**
 * The Bulgarian rules between details fields, after the schema checks: a child in state care cannot be declared
 * (form 2005/2006 т. 6.8), more disabled children than children is refused, and when the children are listed the counts
 * the engine reads must agree with the list (`children_count_mismatch`; the caller derives the counts from the list).
 * A list over its limit is not looked into (it is already refused as a whole).
 */
internal object BgCrossChecks {
    private const val COUNT = "children.count"
    private const val DISABLED = "children.disabled_count"

    fun problems(
        details: Map<*, *>,
        maxChildren: Int?,
    ): List<FieldProblem> {
        val children = (details["children"] as? List<*>).orEmpty().map { it as? Map<*, *> ?: emptyMap<Any, Any>() }
        val listed = children.takeIf { maxChildren == null || it.size <= maxChildren }.orEmpty()
        val inputs = details["details"] as? Map<*, *> ?: emptyMap<Any, Any>()
        return stateCare(listed) + exceeds(inputs) + mismatch(inputs, listed)
    }

    private fun stateCare(children: List<Map<*, *>>): List<FieldProblem> =
        children.mapIndexedNotNull { i, child ->
            FieldProblem("children[$i].notInStateCare", "child_in_state_care").takeIf { child["notInStateCare"] == false }
        }

    private fun exceeds(inputs: Map<*, *>): List<FieldProblem> {
        val count = DetailValues.count(inputs[COUNT]) ?: return emptyList()
        val disabled = DetailValues.count(inputs[DISABLED]) ?: return emptyList()
        return listOfNotNull(FieldProblem("details.$DISABLED", "exceeds_children_count").takeIf { disabled > count })
    }

    private fun mismatch(
        inputs: Map<*, *>,
        children: List<Map<*, *>>,
    ): List<FieldProblem> {
        if (children.isEmpty()) return emptyList()
        val expected = mapOf(COUNT to children.size, DISABLED to children.count { it["disabled"] == true })
        return expected.mapNotNull { (key, value) ->
            val given = DetailValues.count(inputs[key])
            FieldProblem("details.$key", "children_count_mismatch").takeIf { given != null && given != value }
        }
    }
}
