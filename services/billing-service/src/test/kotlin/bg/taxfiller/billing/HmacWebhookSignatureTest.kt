package bg.taxfiller.billing

import bg.taxfiller.billing.client.HmacWebhookSignature
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test

/** The webhook signature (OP14): HMAC-SHA256 over the time, a dot and the exact body, hex, under a made-up key. */
class HmacWebhookSignatureTest {
    private val key = "made-up-signing-key"
    private val signer = HmacWebhookSignature(key)
    private val time = "2026-12-19T10:00:00Z"
    private val body = """{"eventId":"evt_1","type":"charge.succeeded"}""".toByteArray()

    @Test
    fun `the provider's own signature passes, in either letter case`() {
        val sent = signer.signHex(time, body)
        sent.length shouldBe 64
        signer.valid(time, body, sent) shouldBe true
        signer.valid(time, body, sent.uppercase()) shouldBe true
        signer.valid(time, body, " $sent ") shouldBe true
    }

    @Test
    fun `a changed body, time or key fails`() {
        val sent = signer.signHex(time, body)
        signer.valid(time, body + ' '.code.toByte(), sent) shouldBe false
        signer.valid("2026-12-19T10:00:01Z", body, sent) shouldBe false
        HmacWebhookSignature("another-key").valid(time, body, sent) shouldBe false
    }

    @Test
    fun `no key, no signature or a signature that is not hex is refused`() {
        val sent = signer.signHex(time, body)
        HmacWebhookSignature("").valid(time, body, sent) shouldBe false
        HmacWebhookSignature(" ").valid(time, body, sent) shouldBe false
        signer.valid(time, body, null) shouldBe false
        signer.valid(time, body, "") shouldBe false
        signer.valid(time, body, "not-hex") shouldBe false
        signer.valid(time, body, sent.dropLast(2)) shouldBe false
    }
}
