package bg.taxfiller.identity.entity

import java.time.Instant
import java.util.UUID

/** The account's number (AF21, table `account_phone`), sealed; [verifiedAt] null until its code was confirmed. */
data class AccountPhoneEntity(
    val userId: UUID,
    val phoneCipher: String,
    val verifiedAt: Instant?,
) {
    /** Never prints the sealed number. */
    override fun toString(): String = "AccountPhoneEntity(userId=$userId, verified=${verifiedAt != null})"
}

/** One code sent for a number (table `phone_verification`): hashes and times only. */
data class PhoneVerificationEntity(
    val id: UUID,
    val userId: UUID,
    val phoneIndex: String,
    val codeHash: String,
    val createdAt: Instant,
    val expiresAt: Instant,
) {
    override fun toString(): String = "PhoneVerificationEntity(id=$id)"
}
