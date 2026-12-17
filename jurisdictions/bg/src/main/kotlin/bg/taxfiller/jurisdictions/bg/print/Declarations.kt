package bg.taxfiller.jurisdictions.bg.print

/**
 * A person on forms 2005 and 2006 as filing-service gives them: names, personal number (whole for the owner in
 * person, masked with `*` for a delegate) and its kind, `EGN` or `LNCH`. Personal data: never stored, never logged.
 */
data class DeclaredPerson(
    val firstName: String?,
    val middleName: String?,
    val lastName: String?,
    val personalId: String?,
    val personalIdKind: String?,
)

/** The ТЕЛК/НЕЛК decision of a child (form 2006). */
data class DeclaredDecision(
    val number: String?,
    val date: String?,
    val validUntil: String?,
)

/** One child of the declarations: Part II т. 1 to 7 of forms 2005 and 2006. */
data class DeclaredChild(
    val person: DeclaredPerson,
    val birthDate: String?,
    val residence: String?,
    val role: String?,
    val notInStateCare: Boolean?,
    val disabled: Boolean,
    val decision: DeclaredDecision?,
    val otherParent: DeclaredPerson?,
)

/**
 * filing-service's `GET /v1/cases/{id}/details/children`: what forms 2005 and 2006 need, at [caseVersion]. Read with
 * the caller's token on every download and only printed when [caseVersion] is the preparation's own version, so the
 * sheet never shows data of a later version. Never part of the stored snapshot.
 */
data class ChildrenDeclaration(
    val caseVersion: Int,
    val whole: Boolean,
    val declarant: DeclaredPerson,
    val taxResidence: String?,
    val children: List<DeclaredChild>,
)
