package bg.taxfiller.identity.repository

import java.util.UUID

/**
 * Which workspace holds a managed taxpayer (a client without an account of their own, AC01/AC06), for the custodian token
 * exchange (AC05). One workspace at most: custody is never shared. Served by [JdbcTaxpayerRepository] (table `taxpayer`).
 */
fun interface CustodyRepository {
    /** The workspace in custody of [taxpayerId], or null when no workspace holds it (or there is no such taxpayer). */
    fun workspaceOf(taxpayerId: UUID): UUID?
}
