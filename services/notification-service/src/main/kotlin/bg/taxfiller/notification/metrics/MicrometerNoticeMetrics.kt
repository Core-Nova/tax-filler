package bg.taxfiller.notification.metrics

import bg.taxfiller.notification.model.Channel
import bg.taxfiller.notification.model.DeliveryStatus
import bg.taxfiller.notification.model.NoticeMetrics
import bg.taxfiller.notification.model.NoticeRefusal
import io.micrometer.core.instrument.MeterRegistry

/**
 * `notification.refused{reason}`: commands not taken (unknown key, bad refs, flag off; bad recipient ids one each);
 * `notification.delivered{channel,status}`: how deliveries ended; `notification.audience.would_refuse{reason}` (V27): commands
 * sent only because `notifications.audience_strict` is off. Tags are codes only.
 */
class MicrometerNoticeMetrics(
    private val registry: MeterRegistry,
) : NoticeMetrics {
    override fun refused(reason: NoticeRefusal) {
        registry.counter("notification.refused", "reason", reason.code).increment()
    }

    override fun wouldRefuse(reason: NoticeRefusal) {
        registry.counter("notification.audience.would_refuse", "reason", reason.code).increment()
    }

    override fun delivered(
        channel: Channel,
        status: DeliveryStatus,
    ) {
        registry.counter("notification.delivered", "channel", channel.code, "status", status.code).increment()
    }
}
