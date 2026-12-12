package bg.taxfiller.notification.model

import java.util.UUID

/** A keyed hash of an e-mail address. [available] is false while no key is configured; [hash] must not be called then. */
interface AddressHasher {
    val available: Boolean

    /** The same hash for the same address however it is written (case, surrounding spaces). */
    fun hash(address: String): String
}

/** Checks the provider's signature of a webhook call. Without a secret every call is invalid. */
fun interface EmailEventSignature {
    fun valid(
        timestamp: String,
        body: ByteArray,
        signature: String?,
    ): Boolean
}

/** Makes and checks the signed, expiring tokens of unsubscribe links. [available] is false without a secret. */
interface UnsubscribeTokens {
    val available: Boolean

    fun issue(
        accountId: UUID,
        category: EmailCategory,
    ): String

    /** The claim of a token that is genuine and not expired, else null. */
    fun verify(token: String): UnsubscribeClaim?
}

/** Asks whether an address may be written to; used by every e-mail path before it sends. */
interface SuppressionGate {
    /** Why [address] is on the list, null when it is not or the list is switched off. */
    fun reasonFor(address: String): SuppressionReason?
}
