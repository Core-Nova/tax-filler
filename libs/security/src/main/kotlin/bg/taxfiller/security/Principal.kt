package bg.taxfiller.security

/**
 * Roles a user can hold. A user may hold several: an accountant is also a tax user.
 * SUPPORT, ADMIN and ANALYST are staff roles: identity-service requires a second factor for them.
 */
enum class Role {
    TAX_USER,
    ACCOUNTANT,
    SUPPORT,
    ADMIN,
    ANALYST,
}

/**
 * Who is calling. The rule every service follows:
 * authorize against [subject] (whose data it is), audit against [actor] (who is acting).
 *
 * For an ordinary call [actor] is null and the caller is the subject. When an accountant works in a
 * client's case, the token carries the client as subject and the accountant as actor, with the
 * scopes and tax years the client granted.
 */
data class Principal(
    val subject: String,
    val actor: String?,
    val roles: Set<Role>,
    val scopes: Set<String>,
    val taxYears: Set<Int>,
    val sessionId: String?,
    val delegationId: String?,
) {
    /** The person to record in the audit trail. */
    val auditActor: String get() = actor ?: subject

    val isDelegated: Boolean get() = actor != null

    fun hasRole(role: Role): Boolean = role in roles

    /**
     * May this caller perform [scope] on data owned by [ownerId] for [taxYear]?
     * The owner always may. A delegate may only inside the granted scopes and years.
     */
    fun mayAct(
        ownerId: String,
        scope: String,
        taxYear: Int? = null,
    ): Boolean {
        if (subject != ownerId) return false
        if (!isDelegated) return true
        if (scope !in scopes) return false
        return taxYear == null || taxYear in taxYears
    }

    /** Only the owner in person, never a delegate: approving a return, changing credentials. */
    fun isOwnerInPerson(ownerId: String): Boolean = subject == ownerId && !isDelegated
}

object Scopes {
    const val CASE_READ = "case:read"
    const val CASE_WRITE = "case:write"
    const val DOCUMENTS_READ = "documents:read"
    const val DOCUMENTS_WRITE = "documents:write"
    const val FILING_PREPARE = "filing:prepare"

    /** Service-to-service only: reading the flag snapshot from admin-service. Never delegated to a user. */
    const val FLAGS_READ = "flags:read"

    val ALL_DELEGABLE = setOf(CASE_READ, CASE_WRITE, DOCUMENTS_READ, DOCUMENTS_WRITE, FILING_PREPARE)
}
