package bg.taxfiller.jurisdictions.xt

import bg.taxfiller.jurisdiction.DetailsRules
import bg.taxfiller.jurisdiction.FieldProblem
import bg.taxfiller.jurisdiction.IdentifierCheck
import bg.taxfiller.jurisdiction.JurisdictionPack

/** The details checks of XT: the person's `personalId`, when given, must be a valid `xtin` ([XtIdentifier]). */
class XtDetailsRules : DetailsRules {
    override fun validate(
        pack: JurisdictionPack,
        details: Map<String, Any?>,
    ): List<FieldProblem> {
        val id = details[PERSONAL_ID]?.toString() ?: return emptyList()
        return when (XtIdentifier.check(id)) {
            is IdentifierCheck.Valid -> emptyList()
            is IdentifierCheck.Invalid -> listOf(FieldProblem(PERSONAL_ID, INVALID))
        }
    }

    private companion object {
        const val PERSONAL_ID = "personalId"
        const val INVALID = "invalid_personal_id"
    }
}
