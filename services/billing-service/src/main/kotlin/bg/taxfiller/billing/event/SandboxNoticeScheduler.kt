package bg.taxfiller.billing.event

import bg.taxfiller.billing.service.SandboxNoticeDelivery
import org.springframework.scheduling.annotation.Scheduled

/**
 * Posts the sandbox provider's waiting notices to the webhook on a short timer (OP14), as a provider delivers them a
 * moment after the payment. Exists only with `taxfiller.billing.payments.provider=sandbox` and
 * `taxfiller.billing.payments.sandbox-auto-deliver` true; tests call the delivery themselves.
 */
class SandboxNoticeScheduler(
    private val delivery: SandboxNoticeDelivery,
) {
    @Scheduled(fixedDelayString = "\${taxfiller.billing.payments.sandbox-delivery-ms:1000}")
    fun tick() {
        delivery.deliverPending()
    }
}
