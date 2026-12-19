package bg.taxfiller.insights

import bg.taxfiller.common.Currency
import bg.taxfiller.common.Money
import bg.taxfiller.contracts.billing.BillingRestClient
import bg.taxfiller.insights.client.HttpBillingTotals
import bg.taxfiller.insights.config.timedRestClient
import bg.taxfiller.insights.model.BillingUnavailableException
import bg.taxfiller.insights.model.InvoiceAmount
import com.sun.net.httpserver.HttpExchange
import com.sun.net.httpserver.HttpServer
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import java.math.BigDecimal
import java.net.InetSocketAddress
import java.time.Duration
import java.util.UUID
import java.util.concurrent.CopyOnWriteArrayList

/** The invoice totals over HTTP: the caller's token forwarded, batches, refusals, bad answers and a slow billing-service. */
class HttpBillingTotalsTest {
    private lateinit var server: HttpServer
    private val tokens = CopyOnWriteArrayList<String>()
    private val queries = CopyOnWriteArrayList<List<String>>()

    @Volatile private var respond: (HttpExchange) -> Pair<Int, String> = { 200 to """{"items":[]}""" }

    @BeforeEach
    fun start() {
        server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        server.createContext("/v1/invoice-totals") { exchange ->
            tokens += exchange.requestHeaders.getFirst("Authorization").orEmpty()
            queries +=
                exchange.requestURI.query
                    .removePrefix("ids=")
                    .split(",")
            val (status, body) = respond(exchange)
            val bytes = body.toByteArray()
            exchange.responseHeaders.add("Content-Type", "application/json")
            exchange.sendResponseHeaders(status, bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        }
        server.start()
    }

    @AfterEach
    fun stop() = server.stop(0)

    private fun billing(timeout: Duration = Duration.ofSeconds(2)) =
        HttpBillingTotals(BillingRestClient(timedRestClient("http://127.0.0.1:${server.address.port}/", timeout)))

    private fun answering(vararg totals: Triple<UUID, String, String>): (HttpExchange) -> Pair<Int, String> =
        {
            200 to
                totals.joinToString(",", """{"items":[""", "]}") { (id, amount, currency) ->
                    """{"invoiceId":"$id","total":{"amount":"$amount","currency":"$currency"}}"""
                }
        }

    @Test
    fun `totals come back per invoice in their own currency, with the caller's token forwarded`() {
        val leva = UUID.randomUUID()
        val euro = UUID.randomUUID()
        respond = answering(Triple(leva, "100.00", "BGN"), Triple(euro, "50.50", "EUR"))
        val totals = billing().totals(listOf(leva, euro), "token-1")
        totals[leva] shouldBe InvoiceAmount(Money(BigDecimal("100.00"), Currency.BGN))
        totals[euro] shouldBe InvoiceAmount(Money(BigDecimal("50.50"), Currency.EUR))
        tokens.single() shouldBe "Bearer token-1"
        queries.single().toSet() shouldBe setOf(leva.toString(), euro.toString())
    }

    @Test
    fun `what was paid so far comes with the total, nothing paid when the answer has no paid, another currency is not understood`() {
        val part = UUID.randomUUID()
        val plain = UUID.randomUUID()
        respond = {
            200 to
                """{"items":[
                {"invoiceId":"$part","total":{"amount":"120.00","currency":"EUR"},"paid":{"amount":"43.43","currency":"EUR"}},
                {"invoiceId":"$plain","total":{"amount":"10.00","currency":"BGN"}}]}"""
        }
        val totals = billing().totals(listOf(part, plain), "t")
        totals[part] shouldBe InvoiceAmount(Money(BigDecimal("120.00"), Currency.EUR), Money(BigDecimal("43.43"), Currency.EUR))
        totals[part]!!.outstanding() shouldBe Money(BigDecimal("76.57"), Currency.EUR)
        totals[plain] shouldBe InvoiceAmount(Money(BigDecimal("10.00"), Currency.BGN))
        respond = {
            200 to
                """{"items":[{"invoiceId":"$part","total":{"amount":"1.00","currency":"EUR"},"paid":{"amount":"1.00","currency":"BGN"}}]}"""
        }
        shouldThrow<BillingUnavailableException> { billing().totals(listOf(part), "t") }
    }

    @Test
    fun `more than 200 ids are asked in batches`() {
        val ids = List(450) { UUID.randomUUID() }
        billing().totals(ids, "t").size shouldBe 0
        queries.map { it.size }.sorted() shouldBe listOf(50, 200, 200)
    }

    @Test
    fun `a refusal, an error, a bad answer, no token and a timeout are all unavailable`() {
        val id = listOf(UUID.randomUUID())
        listOf(403 to "{}", 500 to "{}", 200 to "not json", 200 to """{"items":[{"invoiceId":"x"}]}""", 200 to "{}").forEach { answer ->
            respond = { answer }
            shouldThrow<BillingUnavailableException> { billing().totals(id, "t") }
        }
        shouldThrow<BillingUnavailableException> { billing().totals(id, null) }
        respond = {
            // test-quality: allow-sleep the fake server must answer slower than the client timeout (150 ms)
            Thread.sleep(600)
            200 to """{"items":[]}"""
        }
        shouldThrow<BillingUnavailableException> { billing(Duration.ofMillis(150)).totals(id, "t") }
    }
}
