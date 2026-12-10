package bg.taxfiller.notification

import bg.taxfiller.notification.client.ExpoPushSender
import bg.taxfiller.notification.client.PushMessage
import bg.taxfiller.notification.client.PushProviderException
import bg.taxfiller.notification.crypto.AesGcmTokenCipher
import bg.taxfiller.notification.crypto.TokenCipherException
import bg.taxfiller.notification.crypto.TokenKeys
import com.fasterxml.jackson.databind.ObjectMapper
import io.kotest.matchers.nulls.shouldBeNull
import io.kotest.matchers.nulls.shouldNotBeNull
import io.kotest.matchers.shouldBe
import io.kotest.matchers.shouldNotBe
import io.kotest.matchers.string.shouldContain
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import java.util.Base64

/** The Expo push adapter through a fake transport, and the sealing of device tokens. */
class PushProviderTest {
    private val json = ObjectMapper()
    private val a = "ExponentPushToken[deviceAaaaaaaa]"
    private val b = "ExponentPushToken[deviceBbbbbbbb]"
    private val message = PushMessage(listOf(a, b), "Title", "Body", mapOf("key" to "conversation.mention", "url" to "taxfiller://firm"))

    @Test
    fun `sends one Expo message per device and reports devices that are gone`() {
        var sent = ""
        val response =
            """{"data":[{"status":"ok","id":"ticket-1"},
               {"status":"error","message":"gone","details":{"error":"DeviceNotRegistered"}}]}"""
        val sender =
            ExpoPushSender(
                { body ->
                    sent = body
                    200 to response
                },
                json,
            )
        val result = sender.send(message)
        result.accepted shouldBe true
        result.ticketId shouldBe "ticket-1"
        result.rejectedTokens shouldBe setOf(b)
        val body = json.readTree(sent)
        body.size() shouldBe 2
        body[0]["to"].asText() shouldBe a
        body[0]["data"]["url"].asText() shouldBe "taxfiller://firm"
    }

    @Test
    fun `an HTTP error from Expo throws without the token in the message`() {
        val e = assertThrows<PushProviderException> { ExpoPushSender({ 503 to "down" }, json).send(message) }
        e.message!! shouldContain "503"
        e.message!! shouldNotContain "device"
    }

    @Test
    fun `nothing accepted is not a success`() {
        val response = """{"data":[{"status":"error","details":{"error":"MessageRateExceeded"}},{"status":"error"}]}"""
        val result = ExpoPushSender({ 200 to response }, json).send(message)
        result.accepted shouldBe false
        result.ticketId.shouldBeNull()
    }

    @Test
    fun `tokens are sealed per device and open only with the same binding`() {
        val keys = TokenKeys.choose("k1:" + Base64.getEncoder().encodeToString(ByteArray(32) { 7 }), "", "https://identity.example")
        val cipher = AesGcmTokenCipher(keys.shouldNotBeNull())
        val sealed = cipher.seal(a, "device-1")
        sealed.payload shouldNotContain "device"
        sealed.keyId shouldBe "k1"
        cipher.open(sealed, "device-1") shouldBe a
        assertThrows<TokenCipherException> { cipher.open(sealed, "device-2") }
        cipher.index(a) shouldBe cipher.index(a)
        cipher.index(a) shouldNotBe cipher.index(b)
    }

    @Test
    fun `no key behind an https issuer means no cipher, the development key only over plain http`() {
        TokenKeys.choose("", "", "https://identity.taxfiller.localhost").shouldBeNull()
        TokenKeys.choose("", "", "http://localhost:8081")!!.activeKeyId shouldBe TokenKeys.DEV_KEY_ID
    }
}
