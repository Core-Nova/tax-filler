package bg.taxfiller.conversation.service

import bg.taxfiller.conversation.model.AttachmentStoreUnavailableException
import bg.taxfiller.conversation.model.InboundMailSource
import bg.taxfiller.conversation.model.PayloadTooLargeException
import bg.taxfiller.conversation.model.ValidationFailedException
import org.slf4j.LoggerFactory
import org.springframework.web.client.RestClientException

/** How one poll went: counts per outcome code. */
data class PollResult(
    val counts: Map<String, Int>,
)

/**
 * Takes raw mail from an [InboundMailSource] (Mailpit in development, AF14) through [RawMailIngestion]. A message is
 * acknowledged (removed at the source) when it was taken, was a repeat, has no firm recipient, or can never be taken
 * (unreadable, too large); one that failed for a passing reason (document-service down, the database) stays for the
 * next tick. The log line has counts per code only, never a message.
 */
class InboundMailPoller(
    private val source: InboundMailSource,
    private val ingestion: RawMailIngestion,
) {
    private val log = LoggerFactory.getLogger(InboundMailPoller::class.java)

    fun pollOnce(limit: Int): PollResult {
        val waiting =
            try {
                source.fetch(limit)
            } catch (_: RestClientException) {
                log.warn("inbound mail source unavailable")
                return PollResult(mapOf(SOURCE_UNAVAILABLE to 1))
            }
        val counts = mutableMapOf<String, Int>()
        val done = mutableListOf<String>()
        waiting.forEach { raw ->
            val code = take(raw.bytes)
            counts.merge(code, 1, Int::plus)
            if (code != RETRY) done.add(raw.sourceId)
        }
        try {
            source.ack(done)
        } catch (_: RestClientException) {
            log.warn("inbound mail source did not acknowledge; repeats will be dropped by Message-ID")
        }
        if (counts.isNotEmpty()) log.info("inbound mail poll {}", counts.toSortedMap())
        return PollResult(counts)
    }

    @Suppress("TooGenericExceptionCaught")
    private fun take(bytes: ByteArray): String =
        try {
            ingestion.ingest(bytes).name.lowercase()
        } catch (_: ValidationFailedException) {
            "unreadable"
        } catch (_: PayloadTooLargeException) {
            "too_large"
        } catch (_: AttachmentStoreUnavailableException) {
            RETRY
        } catch (e: RuntimeException) {
            log.warn("inbound mail not taken: {}", e.javaClass.simpleName)
            RETRY
        }

    private companion object {
        const val RETRY = "retry"
        const val SOURCE_UNAVAILABLE = "source_unavailable"
    }
}
