package bg.taxfiller.billing

import io.kotest.matchers.shouldBe
import java.time.Instant

/** Helpers of the AF40 tests: saving methods through the fake provider's notices and paying with them. */
abstract class SavedMethodTestBase : BillingTestBase() {
    /** A contact of [clientId] starts saving a method of [kind] on the provider's page. */
    protected fun saveMethod(
        who: Member,
        clientId: String,
        kind: String,
    ): Answer = post("portal/payment-methods", who, mapOf("clientId" to clientId, "kind" to kind))

    /** The fake provider's `setup.succeeded` for method [methodId] (made-up token and digits). */
    protected fun setupSucceeded(
        methodId: String,
        token: String,
        last4: String = "4242",
        mandateReference: String? = null,
    ): Map<String, Any> {
        val method =
            mapOf("token" to token, "last4" to last4, "brand" to "visa", "expMonth" to 12, "expYear" to 2030) +
                (mandateReference?.let { mapOf("mandateReference" to it) } ?: emptyMap())
        return mapOf("eventId" to someone(), "type" to "setup.succeeded", "setupId" to methodId, "method" to method)
    }

    /** A card of [clientId] saved by [who] and confirmed by the provider; its id. */
    protected fun activeCard(
        who: Member,
        clientId: String,
    ): String {
        val id = saveMethod(who, clientId, "card").body!!["method"]["id"].asText()
        webhook(setupSucceeded(id, "tok_${someone().take(8)}")).status shouldBe 204
        return id
    }

    /** A direct-debit mandate of [clientId] saved by [who] and confirmed by the provider; its id. */
    protected fun activeMandate(
        who: Member,
        clientId: String,
    ): String {
        val id = saveMethod(who, clientId, "direct_debit").body!!["method"]["id"].asText()
        webhook(setupSucceeded(id, "tok_${someone().take(8)}", last4 = "0001", mandateReference = "MANDATE-0001")).status shouldBe 204
        return id
    }

    /** [who] pays invoice [invoiceId] with saved method [methodId] under [key]. */
    protected fun charge(
        invoiceId: String,
        who: Member,
        methodId: String,
        key: String = someone(),
    ): Answer = create("portal/invoices/$invoiceId/charges", who, mapOf("paymentMethodId" to methodId), key)

    /** The fake provider's outcome of attempt [attemptId] (`charge.succeeded` or `charge.failed` with [failureCode]). */
    protected fun chargeNotice(
        attemptId: String,
        type: String,
        failureCode: String? = null,
    ): Map<String, Any> =
        mapOf("eventId" to someone(), "type" to type, "chargeId" to attemptId, "at" to Instant.now().toString()) +
            (failureCode?.let { mapOf("failureCode" to it) } ?: emptyMap())
}
