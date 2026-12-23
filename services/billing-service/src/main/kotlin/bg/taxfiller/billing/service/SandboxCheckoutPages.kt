package bg.taxfiller.billing.service

import bg.taxfiller.billing.model.CheckoutRequest
import bg.taxfiller.billing.model.HostedCheckouts
import bg.taxfiller.web.NotFoundException
import java.util.UUID

/**
 * The sandbox's hosted checkout page, served by this service in development and browser tests only
 * (`taxfiller.billing.payments.sandbox-pages=true`, with the sandbox provider; V31). It shows what the checkout asks
 * for and offers a test "pay" (the sandbox's `payment.succeeded` notice is delivered to the webhook at once, as the
 * provider's would be a moment later) and "cancel". No card data is asked for: there is none in a test mode.
 */
class SandboxCheckoutPages(
    private val checkouts: HostedCheckouts,
    private val delivery: SandboxNoticeDelivery,
) {
    /** The checkout [id] as it was asked for; unknown (or forgotten after a restart): 404. */
    fun checkout(id: UUID): CheckoutRequest = checkouts.checkout(id) ?: throw NotFoundException()

    /** The payer paid: the notice is delivered now; answers where to send the payer back (null: nowhere configured). */
    fun pay(id: UUID): String? {
        val asked = checkout(id)
        checkouts.completeCheckout(id)
        delivery.deliverPending()
        return asked.returnUrl
    }
}
