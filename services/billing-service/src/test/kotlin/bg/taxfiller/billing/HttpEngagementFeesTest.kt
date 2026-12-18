package bg.taxfiller.billing

import bg.taxfiller.billing.client.HttpEngagementFees
import bg.taxfiller.billing.model.PracticeUnavailableException
import bg.taxfiller.contracts.practice.PracticeRestClient
import com.sun.net.httpserver.HttpServer
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.web.client.RestClient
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

    private fun fees(port: Int = server.address.port) =
        HttpEngagementFees(PracticeRestClient(RestClient.builder().baseUrl("http://127.0.0.1:$port").build()))

    private fun engagement(
        id: UUID,
        fee: String = """{"amount":"120.50","currency":"EUR"}""",
    ) = """{"id":"$id","type":"engagement","version":1,"firmId":"${UUID.randomUUID()}","status":{"key":"active"},"actions":[],"lock":null,
        "data":{"entityId":"${UUID.randomUUID()}","serviceKey":"vat_monthly","from":"2026-01-01","fee":$fee}}"""

    @Test
    fun `a readable engagement gives its fee and service, with the caller's token forwarded`() {
        val id = UUID.randomUUID()
        answers[id.toString()] = 200 to engagement(id)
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
        fees().feeOf(refused, "t") shouldBe null
        fees().feeOf(UUID.randomUUID(), "t") shouldBe null
        val feeless = UUID.randomUUID()
        answers[feeless.toString()] = 200 to """{"data":{}}"""
        fees().feeOf(feeless, "t") shouldBe null
        val badAmount = UUID.randomUUID()
        answers[badAmount.toString()] = 200 to engagement(badAmount, """{"amount":"n/a","currency":"EUR"}""")
        fees().feeOf(badAmount, "t") shouldBe null
        // no token: practice would answer 401, so nothing is asked
        fees().feeOf(UUID.randomUUID(), null) shouldBe null
        val failing = UUID.randomUUID()
        answers[failing.toString()] = 500 to "{}"
        shouldThrow<PracticeUnavailableException> { fees().feeOf(failing, "t") }
        shouldThrow<PracticeUnavailableException> { fees(port = 1).feeOf(failing, "t") }
    }
}
