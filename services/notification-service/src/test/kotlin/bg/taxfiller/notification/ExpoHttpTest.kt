package bg.taxfiller.notification

import bg.taxfiller.notification.client.ExpoPushReceipts
import bg.taxfiller.notification.client.ExpoPushSender
import bg.taxfiller.notification.client.HttpExpoTransport
import bg.taxfiller.notification.client.PushMessage
import bg.taxfiller.notification.client.PushProviderException
import bg.taxfiller.notification.client.expoReceiptsUrl
import com.fasterxml.jackson.databind.ObjectMapper
import com.sun.net.httpserver.HttpExchange
import com.sun.net.httpserver.HttpServer
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import java.net.InetSocketAddress
import java.util.concurrent.CopyOnWriteArrayList

/** The Expo adapter and its HTTP transport against a fake Expo on a local port: nothing here reaches exp.host. */
class ExpoHttpTest {
    private val json = ObjectMapper()
    private val requests = CopyOnWriteArrayList<Pair<String, String>>()
    private val authorizations = CopyOnWriteArrayList<String?>()
    private var status = 200
    private var answer: (String, String) -> String = { _, _ -> """{"data":[]}""" }
    private val server =
        HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0).apply {
            createContext("/") { exchange -> handle(exchange) }
            start()
        }

    private fun handle(exchange: HttpExchange) {
        val body = exchange.requestBody.readAllBytes().decodeToString()
        requests.add(exchange.requestURI.path to body)
        authorizations.add(exchange.requestHeaders.getFirst("Authorization"))
        val bytes = answer(exchange.requestURI.path, body).toByteArray()
        exchange.responseHeaders.add("Content-Type", "application/json")
        exchange.sendResponseHeaders(status, bytes.size.toLong())
        exchange.responseBody.use { it.write(bytes) }
    }

    @AfterEach
    fun stop() = server.stop(0)

    private val sendUrl get() = "http://127.0.0.1:${server.address.port}/--/api/v2/push/send"

    private fun tokens(count: Int) = (1..count).map { "ExponentPushToken[fake%08d]".format(it) }

    private fun message(vararg token: String) =
        PushMessage(
            token.toList(),
            "Title",
            "Body",
            mapOf(
                "key" to "document.read",
                "url" to "taxfiller://account",
            ),
        )

    @Test
    fun `a send is one POST with the generic text, the deep link and the access token`() {
        answer = { _, _ -> """{"data":[{"status":"ok","id":"t-1"}]}""" }
        val sender = ExpoPushSender(HttpExpoTransport(sendUrl, "test-access"), json)
        val result = sender.send(message("ExponentPushToken[fakeOne12345]"))
        result.accepted shouldBe true
        result.tickets shouldBe mapOf("ExponentPushToken[fakeOne12345]" to "t-1")
        requests.single().first shouldBe "/--/api/v2/push/send"
        authorizations.single() shouldBe "Bearer test-access"
        val sent = json.readTree(requests.single().second)[0]
        sent["title"].asText() shouldBe "Title"
        sent["data"]["url"].asText() shouldBe "taxfiller://account"
        sent.fieldNames().asSequence().toSet() shouldBe setOf("to", "title", "body", "data", "sound")
    }

    @Test
    fun `no access token means no Authorization header`() {
        answer = { _, _ -> """{"data":[{"status":"ok","id":"t-1"}]}""" }
        ExpoPushSender(HttpExpoTransport(sendUrl, ""), json).send(message("ExponentPushToken[fakeOne12345]"))
        authorizations.single() shouldBe null
    }

    @Test
    fun `more than 100 devices are sent in requests of at most 100`() {
        answer =
            { _, body -> """{"data":[${(0 until json.readTree(body).size()).joinToString(",") { """{"status":"ok","id":"t-$it"}""" }}]}""" }
        val all = tokens(230)
        val result = ExpoPushSender(HttpExpoTransport(sendUrl, ""), json).send(PushMessage(all, "T", "B", emptyMap()))
        requests.map { json.readTree(it.second).size() } shouldBe listOf(100, 100, 30)
        result.tickets.keys shouldBe all.toSet()
    }

    @Test
    fun `rate limiting (429) and a server error throw a code only, so the delivery is retried`() {
        for (code in listOf(429, 500)) {
            status = code
            answer = { _, _ -> """{"errors":[{"message":"ExponentPushToken[fakeOne12345] is slow"}]}""" }
            val e =
                assertThrows<PushProviderException> {
                    ExpoPushSender(HttpExpoTransport(sendUrl, ""), json).send(message("ExponentPushToken[fakeOne12345]"))
                }
            e.message shouldBe "expo_http_$code"
            e.message!! shouldNotContain "fakeOne"
        }
    }

    @Test
    fun `receipts are read from getReceipts and a missing ticket is simply absent`() {
        answer = { _, _ ->
            """{"data":{"t-ok":{"status":"ok"},
               "t-gone":{"status":"error","message":"x","details":{"error":"DeviceNotRegistered"}},
               "t-big":{"status":"error","details":{"error":"MessageTooBig"}}}}"""
        }
        val receipts = ExpoPushReceipts(HttpExpoTransport(expoReceiptsUrl(sendUrl), ""), json)
        val out = receipts.fetch(listOf("t-ok", "t-gone", "t-big", "t-later"))
        requests.single().first shouldBe "/--/api/v2/push/getReceipts"
        json.readTree(requests.single().second)["ids"].map { it.asText() } shouldBe listOf("t-ok", "t-gone", "t-big", "t-later")
        out.keys shouldBe setOf("t-ok", "t-gone", "t-big")
        out.getValue("t-ok").ok shouldBe true
        out.getValue("t-gone").error shouldBe "DeviceNotRegistered"
        out.getValue("t-big").error shouldBe "MessageTooBig"
    }

    @Test
    fun `the receipts URL is derived from the send URL`() {
        expoReceiptsUrl("https://exp.host/--/api/v2/push/send") shouldBe "https://exp.host/--/api/v2/push/getReceipts"
    }
}
