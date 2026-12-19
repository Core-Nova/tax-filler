package bg.taxfiller.conversation.service

import bg.taxfiller.conversation.model.InboundSignature
import bg.taxfiller.conversation.model.InvalidSignatureException
import bg.taxfiller.conversation.model.PayloadTooLargeException
import java.time.Clock
import java.time.Duration
import java.time.OffsetDateTime
import java.time.format.DateTimeParseException

/**
 * The checks every provider webhook of this service makes before it reads anything of the body, in this order: the size
 * (413 above [maxBytes]), the signature over `X-Timestamp`, a dot and the exact bytes ([signature], compared in constant
 * time under its own secret), then the time within [maxSkew] of ours (all 401 `invalid_signature`), so neither the body
 * nor the time can be changed or replayed later. Shared by the inbound JSON, the raw mail and the delivery-event webhooks.
 */
class WebhookSignatureCheck(
    private val signature: InboundSignature,
    private val maxBytes: Int,
    private val maxSkew: Duration,
    private val clock: Clock,
) {
    fun verify(
        signed: String?,
        timestamp: String?,
        body: ByteArray,
    ) {
        if (body.size > maxBytes) throw PayloadTooLargeException()
        val time = timestamp?.trim().orEmpty()
        val sent =
            try {
                OffsetDateTime.parse(time).toInstant()
            } catch (_: DateTimeParseException) {
                throw InvalidSignatureException()
            }
        if (!signature.valid(time, body, signed)) throw InvalidSignatureException()
        if (Duration.between(sent, clock.instant()).abs() > maxSkew) throw InvalidSignatureException()
    }
}
