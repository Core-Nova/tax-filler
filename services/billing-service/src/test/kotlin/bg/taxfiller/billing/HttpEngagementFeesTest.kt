package bg.taxfiller.billing

import bg.taxfiller.billing.client.HttpEngagementFees
import bg.taxfiller.billing.model.PracticeUnavailableException
import com.sun.net.httpserver.HttpServer
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import java.math.BigDecimal
import java.net.InetSocketAddress
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap

/** The engagement fee over HTTP: the caller's token forwarded, the fee read from the envelope, refusals and outages. */
class HttpEngagementFeesTest {
    private lateinit var server: HttpServer
    private val answers = ConcurrentHashMap<String, Pair<Int, String>>()
    private val tokens = ConcurrentHashMap<String, String>()

    @BeforeEach
    fun start() {
        server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        server.createContext("/v1/engagements/") { exchange ->
            val id = exchange.requestURI.path.substringAfterLast('/')
            tokens[id] = exchange.requestHeaders.getFirst("Authorization").orEmpty()
            val (status, body) = answers[id] ?: (404 to "{}")
            val bytes = body.toByteArray()
            exchange.responseHeaders.add("Content-Type", "application/json")
            exchange.sendResponseHeaders(status, bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        }
        server.start()
    }

    @AfterEach
    fun stop() = server.stop(0)

    private fun fees() = HttpEngagementFees("http://127.0.0.1:${server.address.port}/")

    @Test
    fun `a readable engagement gives its fee and service, with the caller's token forwarded`() {
        val id = UUID.randomUUID()
        answers[id.toString()] = 200 to """{"id":"$id","data":{"serviceKey":"vat_monthly","fee":{"amount":"120.50","currency":"EUR"}}}"""
        val fee = fees().feeOf(id, "token-1")!!
        fee.amount shouldBe BigDecimal("120.50")
        fee.currency shouldBe "EUR"
        fee.serviceKey shouldBe "vat_monthly"
        tokens[id.toString()] shouldBe "Bearer token-1"
    }

    @Test
    fun `a refusal, a missing engagement or one without a fee is not readable, an outage is 503`() {
        val refused = UUID.randomUUID()
        answers[refused.toString()] = 403 to "{}"
        fees().feeOf(refused, null) shouldBe null
        fees().feeOf(UUID.randomUUID(), null) shouldBe null
        val feeless = UUID.randomUUID()
        answers[feeless.toString()] = 200 to """{"data":{}}"""
        fees().feeOf(feeless, null) shouldBe null
        val failing = UUID.randomUUID()
        answers[failing.toString()] = 500 to "{}"
        shouldThrow<PracticeUnavailableException> { fees().feeOf(failing, null) }
        shouldThrow<PracticeUnavailableException> { HttpEngagementFees("http://127.0.0.1:1").feeOf(failing, null) }
    }
}
