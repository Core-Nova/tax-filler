package bg.taxfiller.identity.model

import java.time.Instant
import java.util.UUID

/**
 * The kind of a taxpayer (AC01, table `taxpayer`): [SELF] is a person's own taxpayer (its id is the account id),
 * [MANAGED] a client an accountant workspace holds (AC06 creates them).
 */
enum class TaxpayerKind(
    val code: String,
) {
    SELF("self"),
    MANAGED("managed"),
    ;

    companion object {
        fun of(code: String): TaxpayerKind = entries.first { it.code == code }
    }
}

/**
 * Someone a return is filed for, separate from the login (AC01). A [TaxpayerKind.SELF] taxpayer has [ownerUserId] = [id]
 * and no workspace; a [TaxpayerKind.MANAGED] one has [workspaceId] (the custodian workspace) and, once the client claims it
 * with an account of their own (AC06), [claimedBy]. Ids only: names and identifiers stay in filing-service's sealed details.
 */
data class Taxpayer(
    val id: UUID,
    val kind: TaxpayerKind,
    val ownerUserId: UUID?,
    val workspaceId: UUID?,
    val claimedBy: UUID?,
    val createdAt: Instant,
    val archivedAt: Instant?,
) {
    /** Held in custody by [workspaceId]: managed, not archived and not claimed by the client's own account. */
    val inCustody: Boolean get() = kind == TaxpayerKind.MANAGED && archivedAt == null && claimedBy == null
}
