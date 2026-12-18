package bg.taxfiller.practice.model

import java.time.Instant
import java.util.UUID

/**
 * What the e-signature provider is asked to have signed: the proposal, who signs it (a contact of the client) and how
 * they are reached. [message] is the cover text the member wrote; it goes to the provider only, never to a log or event.
 */
data class SigningRequest(
    val firmId: UUID,
    val proposalId: UUID,
    val recipientId: UUID,
    val channel: String,
    val message: String?,
)

/** The provider's answer to a signing request: its name and its reference for the request. */
data class SignatureTicket(
    val provider: String,
    val reference: String,
)

/** What the provider reports about a proposal, read from a callback whose signature was verified. */
data class SignOutcome(
    val eventId: String,
    val outcome: String,
    val occurredAt: Instant?,
    val documentRef: String?,
    /** AF32: the client's reason when declining online; kept on the proposal, never in an event. */
    val note: String? = null,
) {
    companion object {
        const val VIEWED = "viewed"
        const val SIGNED = "signed"
        const val DECLINED = "declined"
    }
}

/** Reads a provider callback body into a [SignOutcome]; 400 `validation_failed` when it is not one. */
fun interface CallbackReader {
    fun read(body: ByteArray): SignOutcome
}
