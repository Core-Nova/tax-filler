package bg.taxfiller.identity.entity

import java.time.Instant

/** One row of `external_identity` for its owner's export (V49): the provider, its id of the person's account there, the time. */
data class LinkedAccountEntity(
    val provider: String,
    val subject: String,
    val linkedAt: Instant,
) {
    /** Never prints the provider's id: this object may end up in a log line by accident. */
    override fun toString(): String = "LinkedAccountEntity(provider=$provider)"
}
