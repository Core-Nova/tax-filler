package bg.taxfiller.submission

import bg.taxfiller.submission.client.FilingCaseNotFoundException
import bg.taxfiller.submission.client.FilingConflictException
import bg.taxfiller.submission.client.FilingUnavailableException
import bg.taxfiller.submission.client.HttpFilingClient
import com.sun.net.httpserver.HttpServer
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.web.client.RestClient
import java.net.InetSocketAddress
import java.util.UUID
import java.util.concurrent.CopyOnWriteArrayList

/** The real HTTP client against a local stand-in for filing-service. */
class HttpFilingClientTest {
    private lateinit var server: HttpServer
    private val authSeen = CopyOnWriteArrayList<String?>()
    private val caseId = UUID.randomUUID()

    @Volatile private var status = 200

    @Volatile private var body = "{}"

    private fun client(port: Int = server.address.port) = HttpFilingClient(RestClient.builder().baseUrl("http://localhost:$port").build())

    @BeforeEach
    fun start() {
        server = HttpServer.create(InetSocketAddress("localhost", 0), 0)
        server.createContext("/") { exchange ->
            authSeen += exchange.requestHeaders.getFirst("Authorization")
            val bytes = body.toByteArray()
            exchange.responseHeaders.add("Content-Type", "application/json")
            exchange.sendResponseHeaders(status, bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        }
        server.start()
    }

    @AfterEach
    fun stop() = server.stop(0)

    @Test
    fun `reads the case, the missing count and the computation and forwards the caller's token`() {
        body = """{"id":"$caseId","taxYear":2026,"currency":"EUR","status":"in_progress","version":7}"""
        val case = client().case(caseId, "tok")
        case.version shouldBe 7
        case.taxYear shouldBe 2026
        case.currency shouldBe "EUR"

        body = """{"case":{},"currency":"EUR","missing":[{"kind":"QUESTION","key":"Q1"},{"kind":"DETAIL","key":"iban"}]}"""
        client().missingCount(caseId, "tok") shouldBe 2

        body = """{"caseVersion":7,"rulePackVersion":"2026.0.4","computedAt":"2026-11-17T06:00:00Z","computation":{"formRows":[]}}"""
        val computation = client().computation(caseId, "tok")
        computation.caseVersion shouldBe 7
        computation.rulePackVersion shouldBe "2026.0.4"
        computation.computation["formRows"].size() shouldBe 0
        authSeen.toSet() shouldBe setOf("Bearer tok")
    }

    @Test
    fun `404 is case not found, 409 carries only the code, 5xx and bad bodies are unavailable`() {
        status = 404
        shouldThrow<FilingCaseNotFoundException> { client().case(caseId, "t") }
        status = 409
        body = """{"code":"case_changed","detail":"secret detail"}"""
        shouldThrow<FilingConflictException> { client().computation(caseId, "t") }.code shouldBe "case_changed"
        status = 503
        body = """{"code":"engine_unavailable"}"""
        shouldThrow<FilingUnavailableException> { client().computation(caseId, "t") }
        status = 500
        shouldThrow<FilingUnavailableException> { client().case(caseId, "t") }
        status = 200
        body = """{"unexpected":true}"""
        shouldThrow<FilingUnavailableException> { client().case(caseId, "t") }
    }

    @Test
    fun `a connection failure is unavailable`() {
        val port = server.address.port
        server.stop(0)
        shouldThrow<FilingUnavailableException> { client(port).case(caseId, "t") }
    }
}
