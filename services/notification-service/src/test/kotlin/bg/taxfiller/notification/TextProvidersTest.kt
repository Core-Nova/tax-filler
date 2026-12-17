package bg.taxfiller.notification

import bg.taxfiller.notification.client.DevSinkTextSender
import bg.taxfiller.notification.client.HttpSmsSender
import bg.taxfiller.notification.client.HttpTextProvider
import bg.taxfiller.notification.client.HttpViberSender
import bg.taxfiller.notification.client.JdkTextTransport
import bg.taxfiller.notification.client.ProviderFailureException
import bg.taxfiller.notification.client.TextMessage
import bg.taxfiller.notification.client.TextTransport
import com.fasterxml.jackson.databind.ObjectMapper
import com.sun.net.httpserver.HttpExchange
import com.sun.net.httpserver.HttpServer
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import java.io.IOException
import java.net.InetSocketAddress
import java.util.concurrent.CopyOnWriteArrayList

/** AF22: the SMS and Viber adapters against a fake provider on a local port; nothing here leaves the machine. */
class TextProvidersTest {
    private val json = ObjectMapper()
    private val bodies = CopyOnWriteArrayList<String>()
    private val authorizations = CopyOnWriteArrayList<String?>()
    private var status = 200
    private var answer = """{"id":"prov-1"}"""
    private val server =
        HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0).apply {
            createContext("/") { exchange -> handle(exchange) }
            start()
        }

    private fun handle(exchange: HttpExchange) {
        bodies.add(exchange.requestBody.readAllBytes().decodeToString())
        authorizations.add(exchange.requestHeaders.getFirst("Authorization"))
        val bytes = answer.toByteArray()
        exchange.sendResponseHeaders(status, bytes.size.toLong())
        exchange.responseBody.use { it.write(bytes) }
    }

    @AfterEach
    fun stop() = server.stop(0)

    private val url get() = "http://127.0.0.1:${server.address.port}/send"
    private val message = TextMessage("+359000000001", "Title: http://localhost:8082/account")

    private fun sms(token: String = "") = HttpSmsSender(HttpTextProvider("sms", JdkTextTransport(url, token), json))

    private fun failureOf(block: () -> Unit): ProviderFailureException = assertThrows { block() }

    @Test
    fun `an SMS is one POST with the channel, number and text and the provider's id comes back`() {
        sms("secret-token").send(message) shouldBe "prov-1"
        authorizations.single() shouldBe "Bearer secret-token"
        val sent = json.readTree(bodies.single())
        sent["channel"].asText() shouldBe "sms"
        sent["to"].asText() shouldBe "+359000000001"
        sent["text"].asText() shouldBe "Title: http://localhost:8082/account"
    }

    @Test
    fun `no token means no Authorization header, and Viber names its own channel`() {
        HttpViberSender(HttpTextProvider("viber", JdkTextTransport(url, ""), json)).send(message) shouldBe "prov-1"
        authorizations.single() shouldBe null
        json.readTree(bodies.single())["channel"].asText() shouldBe "viber"
    }

    @Test
    fun `429 and 5xx are retryable failures with the status as the code`() {
        for (code in listOf(408, 429, 500, 503)) {
            status = code
            val e = failureOf { sms().send(message) }
            e.code shouldBe "http_$code"
            e.retryable shouldBe true
        }
    }

    @Test
    fun `other 4xx and an answer without an id are permanent failures`() {
        status = 400
        failureOf { sms().send(message) }.let {
            it.code shouldBe "http_400"
            it.retryable shouldBe false
        }
        status = 200
        answer = """{"ok":true}"""
        failureOf { sms().send(message) }.let {
            it.code shouldBe "provider_no_id"
            it.retryable shouldBe false
        }
        answer = "not json"
        failureOf { sms().send(message) }.code shouldBe "provider_no_id"
    }

    @Test
    fun `an unreachable provider is retryable and the error carries no number`() {
        val dead = TextTransport { throw IOException("connect to 127.0.0.1 failed for +359000000001") }
        val e = failureOf { HttpSmsSender(HttpTextProvider("sms", dead, json)).send(message) }
        e.code shouldBe "provider_unreachable"
        e.retryable shouldBe true
        (e.message ?: "") shouldNotContain "359"
    }

    @Test
    fun `the dev sink keeps messages in memory, bounded, and hands out ids`() {
        val sink = DevSinkTextSender("sms")
        val first = sink.send(message)
        first.startsWith("dev-") shouldBe true
        repeat(250) { sink.send(TextMessage("+359000000002", "text $it")) }
        sink.messages().size shouldBe 200
        sink.messages().last().text shouldBe "text 249"
    }
}
