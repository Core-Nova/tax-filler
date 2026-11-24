package bg.taxfiller.identity.entity

import java.time.Instant

/** One row of signing_key. [privateKeyEnc] is the KEK-encrypted PKCS#8 private key; null once the key is retired. */
data class SigningKeyEntity(
    val kid: String,
    val algorithm: String,
    val state: String,
    val publicJwk: String,
    val privateKeyEnc: String?,
    val createdAt: Instant,
    val activateAt: Instant?,
    val activatedAt: Instant?,
    val retireAt: Instant?,
    val retiredAt: Instant?,
) {
    /** A published key that never signed anything yet and waits for its activation time. */
    val isPending: Boolean get() = state == STATE_PUBLISHED && activatedAt == null

    companion object {
        const val STATE_PUBLISHED = "published"
        const val STATE_ACTIVE = "active"
        const val STATE_RETIRED = "retired"
    }
}
