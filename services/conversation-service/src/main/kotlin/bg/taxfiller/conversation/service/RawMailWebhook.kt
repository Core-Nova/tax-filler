package bg.taxfiller.conversation.service

import bg.taxfiller.web.NotFoundException

/**
 * The relay's raw webhook (AF14), in this order before the body is read: the size (413), the signature over
 * `X-Timestamp`, a dot and the exact bytes under the provider secret, with the time within the allowed skew (401
 * `invalid_signature`), all by [check]; then [RawMailIngestion]. A message no firm address takes is 404.
 */
class RawMailWebhook(
    private val check: WebhookSignatureCheck,
    private val ingestion: RawMailIngestion,
) {
    fun receive(
        signed: String?,
        timestamp: String?,
        body: ByteArray,
    ) {
        check.verify(signed, timestamp, body)
        if (ingestion.ingest(body) == RawOutcome.UNROUTED) throw NotFoundException()
    }
}
