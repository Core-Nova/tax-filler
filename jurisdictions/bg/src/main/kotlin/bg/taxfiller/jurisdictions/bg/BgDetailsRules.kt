package bg.taxfiller.jurisdictions.bg

import bg.taxfiller.jurisdiction.DetailsRules
import bg.taxfiller.jurisdiction.FieldProblem
import bg.taxfiller.jurisdiction.IdentifierCheck
import bg.taxfiller.jurisdiction.IdentifierKind
import bg.taxfiller.jurisdiction.IdentifierValidator
import bg.taxfiller.jurisdiction.JurisdictionPack

/**
 * The Bulgarian details checks beyond field types. Until the pack's `details.yaml` names the field types (CY10), a field
 * is an identifier by the naming filing-service uses: a key `egn` or ending in `_egn` is a personal number (ЕГН or ЛНЧ),
 * `eik` / `_eik` a company number, `iban` / `_iban` a bank account. Nested maps and lists are walked, so a child's
 * number is reported as `children[1].egn`. Problems carry the path and a code, never the value.
 */
class BgDetailsRules(
    private val identifiers: List<IdentifierValidator> = BgIdentifier.all(),
) : DetailsRules {
    override fun validate(
        pack: JurisdictionPack,
        details: Map<String, Any?>,
    ): List<FieldProblem> = problems("", details)

    private fun problems(
        prefix: String,
        value: Any?,
    ): List<FieldProblem> =
        when (value) {
            is Map<*, *> -> value.entries.flatMap { (k, v) -> problems(join(prefix, k.toString()), v) }
            is List<*> -> value.flatMapIndexed { i, v -> problems("$prefix[$i]", v) }
            is String -> listOfNotNull(check(prefix, value))
            else -> emptyList()
        }

    private fun check(
        path: String,
        value: String,
    ): FieldProblem? {
        if (value.isBlank()) return null
        val kind = kindOf(path.substringAfterLast('.').substringBefore('[')) ?: return null
        val valid = identifiers.filter { it.kind == kind }.any { it.check(value) is IdentifierCheck.Valid }
        return if (valid) null else FieldProblem(path, "invalid_${kind.fieldType}")
    }

    private fun kindOf(key: String): IdentifierKind? =
        SUFFIXES.entries.firstOrNull { (suffix, _) -> key == suffix || key.endsWith("_$suffix") }?.value

    private fun join(
        prefix: String,
        key: String,
    ): String = if (prefix.isEmpty()) key else "$prefix.$key"

    private companion object {
        val SUFFIXES = mapOf("egn" to IdentifierKind.PERSONAL_ID, "eik" to IdentifierKind.COMPANY_ID, "iban" to IdentifierKind.IBAN)
    }
}
