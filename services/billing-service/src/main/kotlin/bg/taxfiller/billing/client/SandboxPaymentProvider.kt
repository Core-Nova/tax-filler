package bg.taxfiller.billing.client

import bg.taxfiller.billing.model.ChargeRequest
import bg.taxfiller.billing.model.ChargeResult
import bg.taxfiller.billing.model.CheckoutRequest
import bg.taxfiller.billing.model.CheckoutStart
import bg.taxfiller.billing.model.FailureReasons
import bg.taxfiller.billing.model.InProcessNotices
import bg.taxfiller.billing.model.MethodKinds
import bg.taxfiller.billing.model.OutgoingNotice
import bg.taxfiller.billing.model.PaymentProvider
import bg.taxfiller.billing.model.ProviderNotice
import bg.taxfiller.billing.model.ProviderUnavailableException
import bg.taxfiller.billing.model.SetupRequest
import bg.taxfiller.billing.model.SetupStart
import bg.taxfiller.billing.model.WebhookCall
import com.fasterxml.jackson.databind.ObjectMapper
import java.time.Clock
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.ConcurrentLinkedQueue

/**
 * The sandbox's test methods (OP14), as a provider's test mode has test cards: the token a saved method gets decides
 * every charge made with it, so a test or a demo always gets the same outcome. No real card or account exists behind
 * any of them.
 */
object SandboxTokens {
    /** The charge is accepted; `charge.succeeded` follows through the webhook. */
    const val SUCCEEDS = "sandbox_succeeds"

    /** The charge is declined at once (`card_declined`); no notice follows. */
    const val DECLINED = "sandbox_declined"

    /** The customer must finish a step on the provider's page (3-D Secure); the outcome follows that step. */
    const val NEEDS_ACTION = "sandbox_needs_action"

    /** The charge is accepted, then fails later: `charge.failed` (`insufficient_funds`) follows through the webhook. */
    const val FAILS_LATER = "sandbox_fails_later"

    /** The provider cannot be reached (503 `provider_unavailable`). */
    const val UNAVAILABLE = "sandbox_unavailable"

    /** The display hints the sandbox reports for each test method (made-up last digits; no card number exists). */
    internal val LAST4 = mapOf(SUCCEEDS to "4242", DECLINED to "0002", NEEDS_ACTION to "3184", FAILS_LATER to "0341", UNAVAILABLE to "0119")
}

/** Where the sandbox's hosted pages would live: checkouts, method setups and the customer's extra step. */
data class SandboxPages(
    val checkout: String,
    val setup: String,
    val action: String,
)

/**
 * The `sandbox` payment provider (OP14): a provider's test mode, fully inside this process. No money moves and no card
 * data exists. Charges are decided by the saved method's test token ([SandboxTokens]); idempotent on the request's
 * idempotency key, as a provider is. Its notices have the fake provider's shapes ([FakePaymentProvider], which reads
 * them), are signed with the configured webhook secret at the moment they are delivered and wait in an in-memory queue
 * ([InProcessNotices]) until the delivery posts them to the webhook, so they pass the same size, signature, time and
 * once-per-event checks as a real provider's (lost on restart, as a test mode may). What a provider's hosted pages and
 * test dashboard do is here as methods: [completeSetup], [failSetup], [completeCheckout] and [completeAction].
 */
class SandboxPaymentProvider(
    private val pages: SandboxPages,
    private val signature: HmacWebhookSignature,
    private val json: ObjectMapper,
    private val clock: Clock,
) : PaymentProvider,
    InProcessNotices {
    override val name = NAME
    private val shapes = FakePaymentProvider(FakePages(pages.checkout, pages.setup), signature, json)
    private val queue = ConcurrentLinkedQueue<Queued>()
    private val checkouts = ConcurrentHashMap<UUID, CheckoutRequest>()
    private val setups = ConcurrentHashMap<UUID, String>()
    private val actions = ConcurrentHashMap<String, UUID>()
    private val charges = ConcurrentHashMap<String, ChargeResult>()

    override fun startCheckout(request: CheckoutRequest): CheckoutStart {
        checkouts[request.checkoutId] = request
        return CheckoutStart("${NAME}_${request.checkoutId}", page(pages.checkout, request.checkoutId.toString()))
    }

    override fun startSetup(request: SetupRequest): SetupStart {
        setups[request.methodId] = request.kind
        return SetupStart("${NAME}_setup_${request.methodId}", page(pages.setup, request.methodId.toString()))
    }

    override fun charge(request: ChargeRequest): ChargeResult {
        if (request.providerToken == SandboxTokens.UNAVAILABLE) throw ProviderUnavailableException()
        return charges.computeIfAbsent(request.idempotencyKey) { decide(request) }
    }

    override fun detach(providerToken: String) = Unit

    override fun signatureValid(
        timestamp: String,
        body: ByteArray,
        signature: String?,
    ): Boolean = shapes.signatureValid(timestamp, body, signature)

    override fun read(body: ByteArray): ProviderNotice = shapes.read(body)

    override fun drain(max: Int): List<OutgoingNotice> = generateSequence { queue.poll() }.take(max).map(::signed).toList()

    override fun requeue(notice: OutgoingNotice) {
        if (notice.tries + 1 < MAX_TRIES) queue.add(Queued(String(notice.call.body, Charsets.UTF_8), notice.type, notice.tries + 1))
    }

    /** The contact saved test method [testToken] on the setup page of method [methodId]: `setup.succeeded` follows. */
    fun completeSetup(
        methodId: UUID,
        testToken: String,
    ) {
        val kind = setups[methodId] ?: throw IllegalArgumentException("no sandbox setup was started for this method")
        val last4 = SandboxTokens.LAST4[testToken] ?: throw IllegalArgumentException("not a sandbox test token")
        val method =
            mutableMapOf<String, Any>("token" to testToken, "last4" to last4, "brand" to "visa", "expMonth" to 12, "expYear" to EXP_YEAR)
        if (kind == MethodKinds.DIRECT_DEBIT) method["mandateReference"] = "SANDBOX-${methodId.toString().take(8).uppercase()}"
        enqueue(ProviderNotice.SETUP_SUCCEEDED, mapOf("setupId" to methodId.toString(), "method" to method))
    }

    /** The contact gave up on the setup page of method [methodId]: `setup.failed` follows. */
    fun failSetup(methodId: UUID) {
        require(setups.containsKey(methodId)) { "no sandbox setup was started for this method" }
        enqueue(ProviderNotice.SETUP_FAILED, mapOf("setupId" to methodId.toString()))
    }

    /** The payer paid on the checkout page of [checkoutId]: `payment.succeeded` for the amount asked follows. */
    fun completeCheckout(checkoutId: UUID) {
        val asked = checkouts[checkoutId] ?: throw IllegalArgumentException("no sandbox checkout was started")
        val amount = mapOf("amount" to asked.amount.toPlainString(), "currency" to asked.currency)
        enqueue(
            ProviderNotice.SUCCEEDED,
            mapOf("checkoutId" to checkoutId.toString(), "amount" to amount, "paidAt" to clock.instant().toString()),
        )
    }

    /**
     * The customer finished ([approved]) or failed the extra step of charge [providerRef]: `charge.succeeded`, or
     * `charge.failed` with `authentication_failed`, follows. Each step is taken once.
     */
    fun completeAction(
        providerRef: String,
        approved: Boolean,
    ) {
        val attemptId = actions.remove(providerRef) ?: throw IllegalArgumentException("no sandbox step is waiting for this charge")
        if (approved) {
            chargeNotice(attemptId, ProviderNotice.CHARGE_SUCCEEDED, null)
        } else {
            chargeNotice(attemptId, ProviderNotice.CHARGE_FAILED, FailureReasons.AUTHENTICATION_FAILED)
        }
    }

    /** How many notices wait for delivery. */
    fun waiting(): Int = queue.size

    private fun decide(request: ChargeRequest): ChargeResult {
        val ref = "${NAME}_charge_${request.attemptId}"
        return when (request.providerToken) {
            SandboxTokens.SUCCEEDS -> {
                chargeNotice(request.attemptId, ProviderNotice.CHARGE_SUCCEEDED, null)
                ChargeResult.pending(ref)
            }
            SandboxTokens.FAILS_LATER -> {
                chargeNotice(request.attemptId, ProviderNotice.CHARGE_FAILED, FailureReasons.INSUFFICIENT_FUNDS)
                ChargeResult.pending(ref)
            }
            SandboxTokens.NEEDS_ACTION -> {
                actions[ref] = request.attemptId
                ChargeResult(ref, ChargeResult.ACTION_REQUIRED, actionUrl = page(pages.action, ref))
            }
            SandboxTokens.DECLINED -> ChargeResult(ref, ChargeResult.DECLINED, FailureReasons.CARD_DECLINED)
            else -> ChargeResult(ref, ChargeResult.DECLINED, FailureReasons.OTHER)
        }
    }

    private fun chargeNotice(
        attemptId: UUID,
        type: String,
        failureCode: String?,
    ) {
        val fields = mutableMapOf<String, Any>("chargeId" to attemptId.toString(), "at" to clock.instant().toString())
        failureCode?.let { fields["failureCode"] = it }
        enqueue(type, fields)
    }

    private fun enqueue(
        type: String,
        fields: Map<String, Any>,
    ) {
        val body = mapOf("eventId" to "${NAME}_evt_${UUID.randomUUID()}", "type" to type) + fields
        queue.add(Queued(json.writeValueAsString(body), type, 0))
    }

    private fun signed(queued: Queued): OutgoingNotice {
        val bytes = queued.body.toByteArray(Charsets.UTF_8)
        val timestamp = clock.instant().toString()
        return OutgoingNotice(WebhookCall(NAME, signature.signHex(timestamp, bytes), timestamp, bytes), queued.type, queued.tries)
    }

    private fun page(
        base: String,
        id: String,
    ): String = "${base.trimEnd('/')}/$id"

    /** A notice waiting in the queue: its JSON, its type and how often it was tried. */
    private class Queued(
        val body: String,
        val type: String,
        val tries: Int,
    )

    companion object {
        const val NAME = "sandbox"

        /** A notice the webhook refused this often is dropped (a provider gives up after its retries too). */
        const val MAX_TRIES = 5
        private const val EXP_YEAR = 2034
    }
}
