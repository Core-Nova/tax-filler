package bg.taxfiller.jurisdictions.bg

import bg.taxfiller.jurisdiction.DetailField
import bg.taxfiller.jurisdiction.DetailFieldType
import bg.taxfiller.jurisdiction.FieldProblem
import java.time.LocalDate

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
 * A list over its limit is not looked into (it is already refused as a whole). A child whose age gives no relief in the
 * tax year is refused too, so it never enters the counts ([ChildAge], L3-01).
 */
internal object BgCrossChecks {
    private const val COUNT = "children.count"
    private const val DISABLED = "children.disabled_count"

    fun problems(
        details: Map<*, *>,
        maxChildren: Int?,
        taxYear: Int,
    ): List<FieldProblem> {
        val children = (details["children"] as? List<*>).orEmpty().map { it as? Map<*, *> ?: emptyMap<Any, Any>() }
        val listed = children.takeIf { maxChildren == null || it.size <= maxChildren }.orEmpty()
        val inputs = details["details"] as? Map<*, *> ?: emptyMap<Any, Any>()
        return stateCare(listed) + ChildAge.problems(listed, taxYear) + exceeds(inputs) + mismatch(inputs, listed)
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

/**
 * The age conditions of the children reliefs, from the birth date in the ЕГН, else the one given. чл. 22в, ал. 2, т. 2 and ал. 7
 * ЗДДФЛ: a minor, the years of birth and of turning 18 included, so born from the year 18 years before the tax year
 * to the tax year itself. чл. 22г, ал. 2, т. 2: a child with a disability has not turned 18 by 1 January. A child
 * outside them is refused with `child_age_not_eligible`; without a readable date the schema checks speak.
 */
internal object ChildAge {
    private const val CODE = "child_age_not_eligible"
    private const val ADULT_YEARS = 18L

    fun problems(
        children: List<Map<*, *>>,
        taxYear: Int,
    ): List<FieldProblem> =
        children.mapIndexedNotNull { i, child ->
            val born = birthDate(child) ?: return@mapIndexedNotNull null
            val adultOn = born.plusYears(ADULT_YEARS)
            when {
                born.year > taxYear || adultOn.year < taxYear -> FieldProblem("children[$i].${dateField(child)}", CODE)
                child["disabled"] == true && !adultOn.isAfter(LocalDate.of(taxYear, 1, 1)) -> FieldProblem("children[$i].disabled", CODE)
                else -> null
            }
        }

    private fun egnOf(child: Map<*, *>): String? = child["personalId"]?.toString()?.trim()?.takeIf { Egn.isValid(it) }

    private fun birthDate(child: Map<*, *>): LocalDate? =
        egnOf(child)?.let { Egn.birthDate(it) }
            ?: child["birthDate"]?.toString()?.let { runCatching { LocalDate.parse(it.trim()) }.getOrNull() }

    /** The field the date was read from, so the person sees the problem where the date is. */
    private fun dateField(child: Map<*, *>): String = if (egnOf(child) != null) "personalId" else "birthDate"
}
