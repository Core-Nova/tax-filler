package bg.taxfiller.billing

import bg.taxfiller.billing.client.HmacWebhookSignature
import bg.taxfiller.billing.client.SandboxPages
import bg.taxfiller.billing.client.SandboxPaymentProvider
import bg.taxfiller.billing.client.SandboxTokens
import bg.taxfiller.billing.model.ChargeNotice
import bg.taxfiller.billing.model.ChargeRequest
import bg.taxfiller.billing.model.ChargeResult
import bg.taxfiller.billing.model.CheckoutNotice
import bg.taxfiller.billing.model.CheckoutRequest
import bg.taxfiller.billing.model.OutgoingNotice
import bg.taxfiller.billing.model.ProviderNotice
import bg.taxfiller.billing.model.ProviderRefundRequest
import bg.taxfiller.billing.model.ProviderRefundResult
import bg.taxfiller.billing.model.ProviderUnavailableException
import bg.taxfiller.billing.model.SetupNotice
import bg.taxfiller.billing.model.SetupRequest
import com.fasterxml.jackson.databind.ObjectMapper
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldEndWith
import io.kotest.matchers.string.shouldNotContain
import io.kotest.matchers.types.shouldBeInstanceOf
import org.junit.jupiter.api.Test
import java.math.BigDecimal
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import java.util.UUID

/** The sandbox provider (OP14) on its own: outcomes by test token, signed notices it reads back, idempotent charges. */
class SandboxPaymentProviderTest {
    private val key = "made-up-signing-key"
    private val clock = Clock.fixed(Instant.parse("2026-12-19T10:00:00Z"), ZoneOffset.UTC)
    private val sandbox =
        SandboxPaymentProvider(
            SandboxPages("https://pay.example.test/checkout", "https://pay.example.test/setup", "https://pay.example.test/action"),
            HmacWebhookSignature(key),
            ObjectMapper(),
            clock,
        )

    private fun request(
        token: String,
        attempt: UUID = UUID.randomUUID(),
        key: String = UUID.randomUUID().toString(),
    ) = ChargeRequest(attempt, token, "card", BigDecimal("120.00"), "EUR", key, "0000000001")

    /** The one waiting notice, checked to be signed as the webhook checks it, and read by the provider. */
    private fun onlyNotice(): ProviderNotice {
        val notices = sandbox.drain(10)
        notices.size shouldBe 1
        val call = notices.single().call
        call.provider shouldBe "sandbox"
        sandbox.signatureValid(call.timestamp!!, call.body, call.signature) shouldBe true
        call.timestamp shouldBe clock.instant().toString()
        return sandbox.read(call.body)
    }

    @Test
    fun `a succeeding card is pending and its success follows as a notice`() {
        val attempt = UUID.randomUUID()
        val result = sandbox.charge(request(SandboxTokens.SUCCEEDS, attempt))
        result shouldBe ChargeResult.pending("sandbox_charge_$attempt")
        val notice = onlyNotice().shouldBeInstanceOf<ChargeNotice>()
        notice.type shouldBe ProviderNotice.CHARGE_SUCCEEDED
        notice.chargeId shouldBe attempt
        notice.failureCode shouldBe null
    }

    @Test
    fun `a card that fails later is pending and its failure follows as a notice`() {
        val attempt = UUID.randomUUID()
        sandbox.charge(request(SandboxTokens.FAILS_LATER, attempt)).outcome shouldBe ChargeResult.PENDING
        val notice = onlyNotice().shouldBeInstanceOf<ChargeNotice>()
        notice.type shouldBe ProviderNotice.CHARGE_FAILED
        notice.failureCode shouldBe "insufficient_funds"
    }

    @Test
    fun `a declined card or an unknown token is declined at once with no notice`() {
        val declined = sandbox.charge(request(SandboxTokens.DECLINED))
        declined.outcome shouldBe ChargeResult.DECLINED
        declined.failureCode shouldBe "card_declined"
        sandbox.charge(request("tok_unknown")).failureCode shouldBe "other"
        sandbox.drain(10).shouldBeEmpty()
    }

    @Test
    fun `a card that needs a step waits for it, and the step's outcome follows once`() {
        val attempt = UUID.randomUUID()
        val result = sandbox.charge(request(SandboxTokens.NEEDS_ACTION, attempt))
        result.outcome shouldBe ChargeResult.ACTION_REQUIRED
        result.actionUrl!! shouldEndWith "/action/${result.providerRef}"
        sandbox.drain(10).shouldBeEmpty()
        sandbox.completeAction(result.providerRef, approved = false)
        onlyNotice().shouldBeInstanceOf<ChargeNotice>().failureCode shouldBe "authentication_failed"
        shouldThrow<IllegalArgumentException> { sandbox.completeAction(result.providerRef, approved = true) }
        val second = sandbox.charge(request(SandboxTokens.NEEDS_ACTION))
        sandbox.completeAction(second.providerRef, approved = true)
        onlyNotice().type shouldBe ProviderNotice.CHARGE_SUCCEEDED
    }

    @Test
    fun `the same idempotency key is charged once`() {
        val key = UUID.randomUUID().toString()
        val attempt = UUID.randomUUID()
        val first = sandbox.charge(request(SandboxTokens.SUCCEEDS, attempt, key))
        sandbox.charge(request(SandboxTokens.SUCCEEDS, attempt, key)) shouldBe first
        sandbox.drain(10).size shouldBe 1
    }

    @Test
    fun `the unavailable token cannot reach the provider`() {
        shouldThrow<ProviderUnavailableException> { sandbox.charge(request(SandboxTokens.UNAVAILABLE)) }
    }

    @Test
    fun `a saved test method reports its token and made-up hints, a mandate its reference`() {
        val card = UUID.randomUUID()
        sandbox.startSetup(SetupRequest(card, "card")).url shouldEndWith "/setup/$card"
        sandbox.completeSetup(card, SandboxTokens.DECLINED)
        val details = onlyNotice().shouldBeInstanceOf<SetupNotice>().details!!
        details.token shouldBe SandboxTokens.DECLINED
        details.last4 shouldBe "0002"
        details.mandateReference shouldBe null
        val mandate = UUID.randomUUID()
        sandbox.startSetup(SetupRequest(mandate, "direct_debit"))
        sandbox.completeSetup(mandate, SandboxTokens.SUCCEEDS)
        onlyNotice().shouldBeInstanceOf<SetupNotice>().details!!.mandateReference shouldBe
            "SANDBOX-${mandate.toString().take(8).uppercase()}"
        sandbox.failSetup(card)
        onlyNotice().type shouldBe ProviderNotice.SETUP_FAILED
        shouldThrow<IllegalArgumentException> { sandbox.completeSetup(UUID.randomUUID(), SandboxTokens.SUCCEEDS) }
        shouldThrow<IllegalArgumentException> { sandbox.completeSetup(card, "4242424242424242") }
    }

    @Test
    fun `a paid checkout reports the amount asked`() {
        val checkout = UUID.randomUUID()
        sandbox.startCheckout(CheckoutRequest(checkout, BigDecimal("80.50"), "EUR", "0000000002")).providerRef shouldBe
            "sandbox_$checkout"
        sandbox.completeCheckout(checkout)
        val notice = onlyNotice().shouldBeInstanceOf<CheckoutNotice>()
        notice.amount shouldBe BigDecimal("80.50")
        notice.currency shouldBe "EUR"
    }

    @Test
    fun `a refused notice is tried again a few times, then dropped, and is never signed with a wrong key`() {
        sandbox.charge(request(SandboxTokens.SUCCEEDS))
        var notice: OutgoingNotice = sandbox.drain(10).single()
        HmacWebhookSignature("another-key").valid(notice.call.timestamp!!, notice.call.body, notice.call.signature) shouldBe false
        String(notice.call.body) shouldNotContain key
        repeat(SandboxPaymentProvider.MAX_TRIES - 1) {
            sandbox.requeue(notice)
            notice = sandbox.drain(10).single()
        }
        notice.tries shouldBe SandboxPaymentProvider.MAX_TRIES - 1
        sandbox.requeue(notice)
        sandbox.drain(10).shouldBeEmpty()
    }

    @Test
    fun `refunds of a payment it took go through up to what it was, once per key, and others are refused`() {
        val checkoutId = UUID.randomUUID()
        val started =
            sandbox.startCheckout(
                CheckoutRequest(checkoutId, BigDecimal("30.00"), "EUR", "test-plan", "https://app.example.test/back"),
            )
        sandbox.checkout(checkoutId)!!.returnUrl shouldBe "https://app.example.test/back"
        val key = UUID.randomUUID()
        val first = sandbox.refund(ProviderRefundRequest(key, started.providerRef, BigDecimal("20.00"), "EUR"))
        first.outcome shouldBe ProviderRefundResult.SUCCEEDED
        first.providerRef shouldBe "sandbox_refund_$key"
        sandbox.refund(ProviderRefundRequest(key, started.providerRef, BigDecimal("20.00"), "EUR")) shouldBe first
        val tooMuch = sandbox.refund(ProviderRefundRequest(UUID.randomUUID(), started.providerRef, BigDecimal("10.01"), "EUR"))
        tooMuch.failureCode shouldBe "amount_too_high"
        sandbox.refund(ProviderRefundRequest(UUID.randomUUID(), started.providerRef, BigDecimal("10.00"), "EUR")).succeeded shouldBe true
        val foreign = sandbox.refund(ProviderRefundRequest(UUID.randomUUID(), "other_payment", BigDecimal("1.00"), "EUR"))
        foreign.failureCode shouldBe "unknown_payment"
        // a declined charge took nothing, so nothing of it can go back
        val declined = sandbox.charge(request(SandboxTokens.DECLINED))
        sandbox.refund(ProviderRefundRequest(UUID.randomUUID(), declined.providerRef, BigDecimal("1.00"), "EUR")).succeeded shouldBe true
        val charged = sandbox.charge(request(SandboxTokens.SUCCEEDS))
        sandbox.drain(10)
        sandbox.refund(ProviderRefundRequest(UUID.randomUUID(), charged.providerRef, BigDecimal("120.01"), "EUR")).succeeded shouldBe false
    }
}
