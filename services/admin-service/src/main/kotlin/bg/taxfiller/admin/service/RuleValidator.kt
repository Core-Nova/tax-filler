package bg.taxfiller.admin.service

import bg.taxfiller.flags.model.FlagDefinition
import bg.taxfiller.flags.model.FlagRule
import bg.taxfiller.flags.model.FlagType
import bg.taxfiller.security.Role
import bg.taxfiller.web.ProblemException
import org.springframework.http.HttpStatus

/** Refuses a rule that makes no sense for its flag, with a stable code per reason. */
class RuleValidator {
    fun validate(
        definition: FlagDefinition,
        rule: FlagRule,
    ) {
        rule.percentage?.let { if (it !in 0..MAX_PERCENT) refuse("percentage_out_of_range") }
        if (rule.allowList.size > MAX_ALLOW_LIST) refuse("allow_list_too_long")
        if (rule.allowList.any { it.isBlank() || it.length > MAX_SUBJECT_LENGTH }) refuse("allow_list_entry_invalid")
        val known = Role.entries.map { it.name }.toSet()
        if (rule.roles.any { it !in known }) refuse("unknown_role")
        validateVariant(definition, rule.variant)
    }

    private fun validateVariant(
        definition: FlagDefinition,
        variant: String?,
    ) {
        when (definition.type) {
            FlagType.BOOLEAN -> if (variant != null) refuse("variant_not_allowed")
            FlagType.VARIANT -> if (variant != null && variant !in definition.variants) refuse("unknown_variant")
        }
    }

    private fun refuse(code: String): Nothing = throw ProblemException(HttpStatus.BAD_REQUEST, code, "The rule is not valid")

    private companion object {
        const val MAX_PERCENT = 100
        const val MAX_ALLOW_LIST = 1000
        const val MAX_SUBJECT_LENGTH = 128
    }
}
