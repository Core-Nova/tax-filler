package bg.taxfiller.filing.service

import bg.taxfiller.filing.FieldValues
import bg.taxfiller.filing.InvalidFieldValue
import bg.taxfiller.filing.model.ChildDetails
import bg.taxfiller.filing.model.DisabilityDecision
import bg.taxfiller.filing.model.OtherParent
import bg.taxfiller.validation.Egn
import org.springframework.stereotype.Component

/** Checks for names and short texts shared by the details and the children. */
internal object PersonFields {
    private const val MAX_NAME = 100
    private val NAME = Regex("^\\p{L}[\\p{L} '.\\-]*$")

    fun text(raw: String?): String? = raw?.trim()?.ifEmpty { null }

    fun name(raw: String?): String? =
        text(raw)?.also {
            limit(it, MAX_NAME, "invalid_name")
            if (!NAME.matches(it)) throw InvalidFieldValue("invalid_name")
        }

    /** A name that must be there: `required` when blank. */
    fun requiredName(raw: String?): String = name(raw) ?: throw InvalidFieldValue("required")

    fun limit(
        value: String,
        max: Int,
        code: String,
    ) {
        if (value.length > max || value.any { it.isISOControl() }) throw InvalidFieldValue(code)
    }

    /** An ЕГН or ЛНЧ by checksum, without spaces. */
    fun personalId(raw: String?): String? = text(raw)?.let { FieldValues.normalize("egn", it) as String }

    fun date(raw: String?): String? = text(raw)?.let { FieldValues.normalize("date", it) as String }
}

/**
 * Checks the children of forms 2005 and 2006 (Part II, т. 1 to 7) and reports every problem by path
 * (`children[0].personalId`). Values are never echoed.
 */
@Component
class ChildrenValidator {
    internal fun validate(
        raw: List<ChildDetails>?,
        errors: FieldErrors,
    ): List<ChildDetails> {
        val children = raw.orEmpty()
        if (children.size > MAX_CHILDREN) {
            errors.add("children", "too_many_children")
            return emptyList()
        }
        return children.mapIndexed { i, child -> child(child, "children[$i]", errors) }
    }

    private fun child(
        c: ChildDetails,
        path: String,
        errors: FieldErrors,
    ): ChildDetails {
        val personalId = errors.check("$path.personalId") { PersonFields.personalId(c.personalId) ?: throw InvalidFieldValue("required") }
        val birthDate = errors.check("$path.birthDate") { PersonFields.date(c.birthDate) }
        // the form lets the birth date go only when the personal number is an ЕГН (it holds the date)
        if (birthDate == null && personalId != null && !Egn.isValid(personalId)) errors.add("$path.birthDate", "required")
        when (c.notInStateCare) {
            null -> errors.add("$path.notInStateCare", "required")
            false -> errors.add("$path.notInStateCare", "child_in_state_care")
            true -> Unit
        }
        return ChildDetails(
            firstName = errors.check("$path.firstName") { PersonFields.requiredName(c.firstName) },
            middleName = errors.check("$path.middleName") { PersonFields.name(c.middleName) },
            lastName = errors.check("$path.lastName") { PersonFields.requiredName(c.lastName) },
            personalId = personalId,
            birthDate = birthDate,
            residence = errors.check("$path.residence") { choice(c.residence, RESIDENCES, "invalid_residence") },
            role = errors.check("$path.role") { choice(c.role, ROLES, "invalid_role") },
            notInStateCare = c.notInStateCare,
            disabled = c.disabled,
            disabilityDecision = c.disabilityDecision?.let { decision(it, "$path.disabilityDecision", errors) },
            otherParent = c.otherParent?.let { otherParent(it, "$path.otherParent", errors) },
        )
    }

    private fun decision(
        d: DisabilityDecision,
        path: String,
        errors: FieldErrors,
    ): DisabilityDecision? {
        val result =
            DisabilityDecision(
                number =
                    errors.check(
                        "$path.number",
                    ) { PersonFields.text(d.number)?.also { PersonFields.limit(it, MAX_TEXT, "invalid_text") } },
                date = errors.check("$path.date") { PersonFields.date(d.date) },
                validUntil = errors.check("$path.validUntil") { PersonFields.date(d.validUntil) },
            )
        return result.takeUnless { it.number == null && it.date == null && it.validUntil == null }
    }

    private fun otherParent(
        p: OtherParent,
        path: String,
        errors: FieldErrors,
    ): OtherParent? {
        val result =
            OtherParent(
                firstName = errors.check("$path.firstName") { PersonFields.name(p.firstName) },
                middleName = errors.check("$path.middleName") { PersonFields.name(p.middleName) },
                lastName = errors.check("$path.lastName") { PersonFields.name(p.lastName) },
                personalId = errors.check("$path.personalId") { PersonFields.personalId(p.personalId) },
            )
        if (result == OtherParent()) return null
        if (result.firstName == null && PersonFields.text(p.firstName) == null) errors.add("$path.firstName", "required")
        if (result.lastName == null && PersonFields.text(p.lastName) == null) errors.add("$path.lastName", "required")
        return result
    }

    private fun choice(
        raw: String?,
        allowed: Set<String>,
        code: String,
    ): String {
        val value = PersonFields.text(raw) ?: throw InvalidFieldValue("required")
        if (value !in allowed) throw InvalidFieldValue(code)
        return value
    }

    private companion object {
        const val MAX_CHILDREN = 20
        const val MAX_TEXT = 100
        val RESIDENCES = setOf("BG", "EU_EEA")

        /** Form 2005/2006 Part II т. 1 to 6: the declarant's role on 31 December. */
        val ROLES = setOf("parent", "foster_parent", "guardian", "relative_family", "parent_after_divorce", "parent_unmarried")
    }
}
