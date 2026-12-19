package bg.taxfiller.billing.service

import bg.taxfiller.billing.model.InProcessNotices
import bg.taxfiller.billing.model.OutgoingNotice
import org.slf4j.LoggerFactory

/**
 * Delivers an in-process provider's notices (the sandbox, OP14) to the payment webhook, exactly as a provider's own
 * delivery would arrive: signed, through [PaymentWebhookService.receive] with its size, signature, time window and
 * once-per-event checks. A notice the webhook refuses goes back to the queue for the next run (the provider retries);
 * only the notice type and the refusal's class are logged, never the body.
 */
class SandboxNoticeDelivery(
    private val notices: InProcessNotices,
    private val webhook: PaymentWebhookService,
) {
    /** Delivers up to [max] waiting notices; returns how many the webhook took. */
    fun deliverPending(max: Int = DEFAULT_BATCH): Int = notices.drain(max).count(::deliver)

    // Any refusal (404, 400, 401, a database error) is a failed delivery to retry, as a provider treats a non-2xx answer.
    @Suppress("TooGenericExceptionCaught")
    private fun deliver(notice: OutgoingNotice): Boolean =
        try {
            webhook.receive(notice.call)
            true
        } catch (e: RuntimeException) {
            log.warn("sandbox notice {} not taken (try {}): {}", notice.type, notice.tries + 1, e.javaClass.simpleName)
            notices.requeue(notice)
            false
        }

    private companion object {
        const val DEFAULT_BATCH = 100
        val log = LoggerFactory.getLogger(SandboxNoticeDelivery::class.java)!!
    }
}
