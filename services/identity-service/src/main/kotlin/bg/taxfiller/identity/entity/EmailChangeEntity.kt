package bg.taxfiller.identity.entity

import java.time.Instant
import java.util.UUID

/** One open e-mail change (G17a, table `email_change`): the account, the address it is to get and when the link stops working. */
data class EmailChangeEntity(
    val id: UUID,
    val userId: UUID,
    val newEmail: String,
    val expiresAt: Instant,
) {
    /** Never prints the address. */
    override fun toString(): String = "EmailChangeEntity(id=$id)"
}
