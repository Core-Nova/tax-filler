package bg.taxfiller.submission

import bg.taxfiller.contracts.filing.FilingRestClient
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
    private val requestsSeen = CopyOnWriteArrayList<String>()
    private val caseId = UUID.randomUUID()

    @Volatile private var status = 200

    @Volatile private var body = "{}"

    /** When set, a read with `reveal=egn` answers this status (a delegate is refused with 403). */
    @Volatile private var revealStatus: Int? = null

    private fun client(port: Int = server.address.port): HttpFilingClient {
        val filing = FilingRestClient(RestClient.builder().baseUrl("http://localhost:$port").build())
        return HttpFilingClient(filing, filing, filing, filing, filing)
    }

    /** The contract's full shape of a case (`Case`); [extra] is a trailing property such as `"kind":"corrective"`. */
    private fun caseJson(
        version: Int = 7,
        extra: String = "",
    ) = """{"id":"$caseId","taxYear":2026,"currency":"EUR","status":"in_progress","version":$version$extra}"""

    @BeforeEach
    fun start() {
        server = HttpServer.create(InetSocketAddress("localhost", 0), 0)
        server.createContext("/") { exchange ->
            authSeen += exchange.requestHeaders.getFirst("Authorization")
            requestsSeen += exchange.requestURI.toString()
            val refused = revealStatus.takeIf { exchange.requestURI.query?.contains("reveal=egn") == true }
            val bytes = (if (refused != null) """{"code":"owner_in_person_required"}""" else body).toByteArray()
            exchange.responseHeaders.add("Content-Type", "application/json")
            exchange.sendResponseHeaders(refused ?: status, bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        }
        server.start()
    }

    @AfterEach
    fun stop() = server.stop(0)

    @Test
    fun `reads the case, the missing count and the computation and forwards the caller's token`() {
        body = caseJson()
        client().case(caseId, "tok").taxpayerId shouldBe null
        val owner = UUID.randomUUID()
        body = caseJson(extra = ""","taxpayerId":"$owner"""")
        val case = client().case(caseId, "tok")
        case.taxpayerId shouldBe owner
        case.version shouldBe 7
        case.taxYear shouldBe 2026
        case.currency shouldBe "EUR"
        case.corrective shouldBe false
        body = caseJson(1, ""","kind":"corrective"""")
        client().case(caseId, "tok").corrective shouldBe true

        body =
            """{"case":${caseJson()},"currency":"EUR","missing":[
                {"kind":"QUESTION","key":"Q1","reason":{"bg":"в","en":"e"},"refs":[]},
                {"kind":"DETAIL","key":"iban","reason":{"bg":"в","en":"e"},"refs":[]}]}"""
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

    private fun details(masked: Boolean) =
        """{"case":${caseJson()},"stored":{"details":{},"spouse":{"firstName":"Мария","lastName":"Тестова",
            "personalId":"${if (masked) "******0001" else SampleData.SPOUSE_EGN}","loanSignedBy":"self"},
            "repairedHome":{"settlement":"Тестоград","postcode":"9999","street":"ул. Пробна 7"}}}"""

    private fun Map<String, Any?>.at(vararg path: String): Any? =
        path.fold<String, Any?>(this) { node, key -> (node as? Map<*, *>)?.get(key) }

    @Test
    fun `reads the details with the whole number first, and the caller's token, as filing answered them`() {
        body = details(masked = false)
        val answer = client().caseDetails(caseId, "tok")
        answer.at("case", "version") shouldBe 7
        answer.at("stored", "spouse", "firstName") shouldBe "Мария"
        answer.at("stored", "spouse", "personalId") shouldBe SampleData.SPOUSE_EGN
        answer.at("stored", "repairedHome", "settlement") shouldBe "Тестоград"
        requestsSeen.toList() shouldBe listOf("/v1/cases/$caseId/details?reveal=egn")
        authSeen.toSet() shouldBe setOf("Bearer tok")
    }

    @Test
    fun `a refused whole number falls back to the masked read`() {
        revealStatus = 403
        body = details(masked = true)
        client().caseDetails(caseId, "tok").at("stored", "spouse", "personalId") shouldBe "******0001"
        requestsSeen.toList() shouldBe listOf("/v1/cases/$caseId/details?reveal=egn", "/v1/cases/$caseId/details")
    }

    @Test
    fun `reads the children answer for the declarations`() {
        body = """{"caseVersion":4,"whole":true,"declarant":{"firstName":"Тест"},"children":[]}"""
        val answer = client().childrenDetails(caseId, "tok")
        answer["caseVersion"] shouldBe 4
        answer.at("declarant", "firstName") shouldBe "Тест"
        requestsSeen.toList() shouldBe listOf("/v1/cases/$caseId/details/children")
    }

    @Test
    fun `a refusal of the plain read, 404 and a body that is not an object are the usual failures`() {
        revealStatus = 403
        status = 403
        shouldThrow<FilingUnavailableException> { client().caseDetails(caseId, "t") }
        revealStatus = null
        status = 404
        shouldThrow<FilingCaseNotFoundException> { client().caseDetails(caseId, "t") }
        status = 200
        body = """["not an object"]"""
        shouldThrow<FilingUnavailableException> { client().caseDetails(caseId, "t") }
        shouldThrow<FilingUnavailableException> { client().childrenDetails(caseId, "t") }
    }

    @Test
    fun `a connection failure is unavailable`() {
        val port = server.address.port
        server.stop(0)
        shouldThrow<FilingUnavailableException> { client(port).case(caseId, "t") }
    }
}
