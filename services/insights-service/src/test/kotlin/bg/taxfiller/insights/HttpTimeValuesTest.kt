package bg.taxfiller.insights

import bg.taxfiller.common.Currency
import bg.taxfiller.contracts.work.WorkRestClient
import bg.taxfiller.insights.client.HttpTimeValues
import bg.taxfiller.insights.config.timedRestClient
import bg.taxfiller.insights.model.TimeValuesUnavailableException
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
import java.time.LocalDate
import java.util.UUID
import java.util.concurrent.CopyOnWriteArrayList

/** The value of time over HTTP: the caller's token and the period forwarded, a 404 (time tracking off), refusals and slow answers. */
class HttpTimeValuesTest {
    private lateinit var server: HttpServer
    private val seen = CopyOnWriteArrayList<Pair<String, String>>()

    @Volatile private var respond: (HttpExchange) -> Pair<Int, String> = { 200 to timeValues("") }

    @BeforeEach
    fun start() {
        server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        server.createContext("/v1/time-values") { exchange ->
            seen += exchange.requestHeaders.getFirst("Authorization").orEmpty() to exchange.requestURI.query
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

    private fun client(timeout: Duration = Duration.ofSeconds(2)) =
        HttpTimeValues(WorkRestClient(timedRestClient("http://127.0.0.1:${server.address.port}/", timeout)))

    /** The contract's full shape: the period (required) and the items. */
    private fun timeValues(items: String) = """{"from":"2026-12-01","to":"2026-12-31","items":[$items]}"""

    private val from = LocalDate.parse("2026-12-01")
    private val to = LocalDate.parse("2026-12-31")

    @Test
    fun `values are read for the period with the caller's token, a cost only when work-service sent one`() {
        val id = UUID.randomUUID()
        respond = {
            200 to
                timeValues(
                    """
                {"clientId":"$id","currency":"EUR","billableMinutes":300,"billedMinutes":120,"unratedMinutes":0,
                 "billableValue":"500.00","billedValue":"200.00","wipValue":"300.00","cost":"40.00","costedMinutes":300},
                {"currency":"BGN","billableMinutes":60,"billedMinutes":0,"unratedMinutes":60,
                 "billableValue":"0.00","billedValue":"0.00","wipValue":"0.00"}""",
                )
        }
        val lines = client().values(from, to, "token-1")!!
        seen.single() shouldBe ("Bearer token-1" to "from=2026-12-01&to=2026-12-31")
        lines[0].clientId shouldBe id
        lines[0].currency shouldBe Currency.EUR
        lines[0].wipValue shouldBe BigDecimal("300.00")
        lines[0].cost shouldBe BigDecimal("40.00")
        lines[1].clientId shouldBe null
        lines[1].cost shouldBe null
        lines[1].costedMinutes shouldBe null
    }

    @Test
    fun `404 is time tracking off for the firm, anything else is unavailable`() {
        respond = { 404 to "{}" }
        client().values(from, to, "t") shouldBe null
        val unknownCurrency =
            """{"currency":"XXX","billableMinutes":1,"billedMinutes":0,"unratedMinutes":0,"billableValue":"1","billedValue":"0","wipValue":"1"}"""
        listOf(403 to "{}", 500 to "{}", 200 to """{"nope":1}""", 200 to timeValues(unknownCurrency)).forEach { answer ->
            respond = { answer }
            shouldThrow<TimeValuesUnavailableException> { client().values(from, to, "t") }
        }
        shouldThrow<TimeValuesUnavailableException> { client().values(from, to, null) }
    }

    @Test
    fun `a slow work-service is unavailable, not waited for`() {
        respond = {
            // test-quality: allow-sleep the fake server must answer slower than the client timeout
            Thread.sleep(600)
            200 to timeValues("")
        }
        shouldThrow<TimeValuesUnavailableException> { client(Duration.ofMillis(150)).values(from, to, "t") }
    }
}
