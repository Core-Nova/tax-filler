package bg.taxfiller.contracts

import bg.taxfiller.contracts.billing.BillingRestClient
import bg.taxfiller.contracts.billing.ListInvoiceTotalsQuery
import bg.taxfiller.contracts.taxengine.TaxEngineRestClient
import com.sun.net.httpserver.HttpExchange
import com.sun.net.httpserver.HttpServer
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.web.client.HttpClientErrorException
import org.springframework.web.client.RestClient
import org.springframework.web.client.RestClientException
import java.net.InetSocketAddress
import java.time.LocalDate
import java.util.UUID

/** F02: the generated clients send the route, the query and the token, and read the contract's shapes. */
class GeneratedClientsTest {
    private lateinit var server: HttpServer
    private val seen = mutableListOf<String>()
    private var answer = DEADLINES

    @BeforeEach
    fun start() {
        server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        server.createContext("/") { exchange -> reply(exchange) }
        server.start()
    }

    @AfterEach
    fun stop() = server.stop(0)

    private fun reply(exchange: HttpExchange) {
        seen.add("${exchange.requestURI} ${exchange.requestHeaders.getFirst("Authorization")}")
        val status = if (exchange.requestURI.path.contains("/2031/")) 404 else 200
        val body = if (status == 404) "{}".toByteArray() else answer.toByteArray()
        exchange.responseHeaders.add("Content-Type", "application/json")
        exchange.sendResponseHeaders(status, body.size.toLong())
        exchange.responseBody.use { it.write(body) }
    }

    private fun http() = RestClient.builder().baseUrl("http://127.0.0.1:${server.address.port}").build()

    @Test
    fun `an answer of the contract's shape is read, unknown fields are ignored, the token is sent`() {
        val deadlines = TaxEngineRestClient(http()).getDeadlines("BG", 2026, "t1")
        deadlines.deadlines.single().due shouldBe LocalDate.parse("2027-04-30")
        deadlines.penalties.single().min shouldBe null
        deadlines.corrections shouldBe null
        seen.single() shouldBe "/v1/BG/2026/deadlines Bearer t1"
    }

    @Test
    fun `an error status stays Spring's exception and an answer without a required field is not readable`() {
        shouldThrow<HttpClientErrorException.NotFound> { TaxEngineRestClient(http()).getDeadlines("BG", 2031, "t") }
        answer = """{"taxYear":2026,"deadlines":[]}"""
        shouldThrow<RestClientException> { TaxEngineRestClient(http()).getDeadlines("BG", 2026, "t") }
    }

    @Test
    fun `query parameters go in the contract's form`() {
        val ids = listOf(UUID(0, 1), UUID(0, 2))
        answer = """{"items":[{"invoiceId":"${ids[0]}","total":{"amount":"10.50","currency":"EUR"}}]}"""
        val totals = BillingRestClient(http()).listInvoiceTotals(ListInvoiceTotalsQuery(ids), "t")
        seen.single() shouldContain "/v1/invoice-totals?ids=${ids[0]},${ids[1]}"
        val total = totals.items.single().total
        total.amount shouldBe "10.50"
    }

    private companion object {
        const val DEADLINES = """{"taxYear":2026,"currency":"EUR","packVersion":"1","packChecksum":"x",
            "nonWorkingDaysApplied":false,"somethingNew":1,
            "deadlines":[{"ruleKey":"annual_personal_return","title":{"bg":"Г","en":"A"},"serviceKeys":[],
              "entityKinds":["person"],"period":"2026","due":"2027-04-30","legalRef":"чл. 53","penalty":null,"verify":true}],
            "obligations":[],
            "penalties":[{"key":"late","legalRef":"x","min":null,"max":"500.00","repeatMax":null,"convertedFrom":null,
              "verify":true}]}"""
    }
}
