package bg.taxfiller.filing

import bg.taxfiller.filing.model.EngineCaseInput
import bg.taxfiller.filing.model.EngineJurisdiction
import com.fasterxml.jackson.databind.ObjectMapper
import com.sun.net.httpserver.HttpServer
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import java.net.InetSocketAddress
import java.util.concurrent.CopyOnWriteArrayList

/** CY05: filing-service calls tax-engine on the jurisdiction paths and sends the case's pack version; CY06: the pack's currency. */
class HttpEngineClientTest {
    private lateinit var server: HttpServer
    private val seen = CopyOnWriteArrayList<String>()
    private val bodies = CopyOnWriteArrayList<String>()
    private var packBody = """{"country":"BG","taxYear":2026,"currency":"EUR"}"""

    @BeforeEach
    fun start() {
        server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        server.createContext("/v1/") {
            seen += "${it.requestMethod} ${it.requestURI.path}"
            bodies += it.requestBody.readAllBytes().toString(Charsets.UTF_8)
            val body = (if (it.requestURI.path.endsWith("/pack")) packBody else """{"valid":true}""").toByteArray()
            it.responseHeaders.add("Content-Type", "application/json")
            it.sendResponseHeaders(200, body.size.toLong())
            it.responseBody.use { out -> out.write(body) }
        }
        server.start()
    }

    @AfterEach
    fun stop() = server.stop(0)

    private fun client() = HttpEngineClient(FilingProperties("http://127.0.0.1:${server.address.port}", listOf(2026), "BG"))

    private val bg2026 = EngineJurisdiction("BG", 2026)

    @Test
    fun `every call names the country and the year in the path`() {
        val engine = client()
        engine.next(bg2026, emptyMap(), "t")
        engine.validate(bg2026, "S2", "yes", "t")
        engine.requiredDocuments(bg2026, emptyMap(), "t")
        engine.documentFields(bg2026, "sb_45_5", "t")
        engine.compute(bg2026, EngineCaseInput(emptyMap(), emptyList(), emptyMap()), "t")
        engine.missing(bg2026, EngineCaseInput(emptyMap(), emptyList(), emptyMap()), "t")
        engine.currency(bg2026, "t")
        seen shouldBe
            listOf(
                "POST /v1/BG/2026/interview/next",
                "POST /v1/BG/2026/interview/validate",
                "POST /v1/BG/2026/documents/required",
                "GET /v1/BG/2026/documents/fields/sb_45_5",
                "POST /v1/BG/2026/compute",
                "POST /v1/BG/2026/missing",
                "GET /v1/BG/2026/pack",
            )
    }

    @Test
    fun `the computation input carries the pack version the case is pinned to`() {
        client().compute(bg2026, EngineCaseInput(emptyMap(), emptyList(), emptyMap(), packVersion = "2026.0.15"), "t")
        ObjectMapper().readTree(bodies.single()).path("packVersion").asText() shouldBe "2026.0.15"
    }

    @Test
    fun `the currency of a new case is the pack's and a malformed answer is an unavailable engine`() {
        client().currency(bg2026, "t") shouldBe "EUR"
        packBody = """{"country":"BG","taxYear":2026,"currency":"euro"}"""
        shouldThrow<EngineUnavailableException> { client().currency(bg2026, "t") }
        val unreachable = HttpEngineClient(FilingProperties("http://127.0.0.1:1", listOf(2026), "BG"))
        shouldThrow<EngineUnavailableException> { unreachable.currency(bg2026, "t") }
    }
}
