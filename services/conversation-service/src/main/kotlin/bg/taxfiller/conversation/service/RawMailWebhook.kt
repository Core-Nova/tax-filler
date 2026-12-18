package bg.taxfiller.conversation.service

import bg.taxfiller.conversation.model.InboundSignature
import bg.taxfiller.conversation.model.InvalidSignatureException
import bg.taxfiller.conversation.model.PayloadTooLargeException
import bg.taxfiller.web.NotFoundException
import java.time.Clock
import java.time.Duration
import java.time.OffsetDateTime
import java.time.format.DateTimeParseException

/**
 * The relay's raw webhook (AF14), in this order before the body is read: the size (413), the signature over
 * `X-Timestamp`, a dot and the exact bytes under the provider secret, with the time within [maxSkew] (401
 * `invalid_signature`), then [RawMailIngestion]. A message no firm address takes is 404.
 */
class RawMailWebhook(
    private val signature: InboundSignature,
    private val ingestion: RawMailIngestion,
    private val maxBytes: Int,
    private val maxSkew: Duration,
    private val clock: Clock,
) {
    fun receive(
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
        if (ingestion.ingest(body) == RawOutcome.UNROUTED) throw NotFoundException()
    }
}
