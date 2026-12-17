package bg.taxfiller.identity.repository

import java.util.UUID

/**
 * Which workspace holds a managed taxpayer (a client without an account of their own, AC01/AC06), for the custodian token
 * exchange (AC05). One workspace at most: custody is never shared.
 */
fun interface CustodyRepository {
    /** The workspace in custody of [taxpayerId], or null when no workspace holds it (or there is no such taxpayer). */
    fun workspaceOf(taxpayerId: UUID): UUID?
}

/**
 * The only custody source until managed taxpayers exist (AC06 adds their table and its writer): nobody is in custody,
 * so every custodian exchange is refused with `not_found`.
 */
class NoCustodyRepository : CustodyRepository {
    override fun workspaceOf(taxpayerId: UUID): UUID? = null
}
