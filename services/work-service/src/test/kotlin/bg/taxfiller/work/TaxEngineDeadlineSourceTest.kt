package bg.taxfiller.work

import bg.taxfiller.contracts.taxengine.TaxEngineRestClient
import bg.taxfiller.work.client.TaxEngineDeadlineSource
import bg.taxfiller.work.model.DeadlinesUnavailableException
import bg.taxfiller.work.model.RuleCondition
import bg.taxfiller.work.model.RuleDeadline
import bg.taxfiller.work.model.RulePenalty
import bg.taxfiller.work.model.ServiceTerms
import com.sun.net.httpserver.HttpServer
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.web.client.RestClient
import java.net.InetSocketAddress
import java.time.LocalDate
import java.util.concurrent.CopyOnWriteArrayList

/** The real client against a local stand-in for tax-engine answering in the shape of `GET /v1/{year}/deadlines` (AX11). */
class TaxEngineDeadlineSourceTest {
    private lateinit var server: HttpServer
    private val seen = CopyOnWriteArrayList<String>()

    @Volatile private var status = 200

    @Volatile private var body = "{}"

    private fun source() =
        TaxEngineDeadlineSource(TaxEngineRestClient(RestClient.builder().baseUrl("http://localhost:${server.address.port}").build()), "BG")

    @BeforeEach
    fun start() {
        server = HttpServer.create(InetSocketAddress("localhost", 0), 0)
        server.createContext("/") { exchange ->
            seen += "${exchange.requestURI} ${exchange.requestHeaders.getFirst("Authorization")}"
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
    fun `reads tax-engine's deadlines with their extra fields and forwards the token`() {
        body = ENGINE_ANSWER
        source().deadlines(2026, "tok") shouldContainExactly
            listOf(
                RuleDeadline(
                    "vat_return_monthly",
                    setOf("vat_monthly"),
                    "2026-01",
                    LocalDate.parse("2026-02-14"),
                    RulePenalty("vat_return_late", "ЗДДС чл. 179", java.math.BigDecimal("5112.92"), "EUR", true),
                    title = "ДДС",
                ),
                RuleDeadline("annual_personal_return", setOf("personal_return"), "2026", LocalDate.parse("2027-04-30"), title = "ГДД"),
            )
        seen.single() shouldBe "/v1/BG/2026/deadlines Bearer tok"
    }

    @Test
    fun `reads conditions, services and the fine in force the day after the deadline (TX02)`() {
        body = CONDITIONAL_ANSWER
        val (vies, late) = source().deadlines(2026, "tok")
        vies.conditions shouldContainExactly listOf(RuleCondition("eu_business_supplies", "eq", "true"))
        vies.optional shouldBe true
        vies.once shouldBe false
        // 14 February 2026 is a Saturday: the last day is the Monday after it
        vies.due shouldBe LocalDate.parse("2026-02-16")
        vies.statutoryDue shouldBe LocalDate.parse("2026-02-14")
        vies.services shouldBe
            mapOf("vies_monthly" to ServiceTerms(setOf("company"), listOf(RuleCondition("individuals_paid", "eq", "true"))))
        // due 14 February 2026: the range of 2026; due 14 January 2027: the highest one of 2027 the entity pays
        vies.penalty!!.max shouldBe java.math.BigDecimal("5112.92")
        vies.penalty!!.verify shouldBe true
        late.penalty!!.max shouldBe java.math.BigDecimal("10000.00")
        late.penalty!!.verify shouldBe false
        late.once shouldBe true
    }

    @Test
    fun `no section is no deadlines and a failing engine is unavailable`() {
        status = 404
        body = """{"code":"deadlines_not_defined"}"""
        source().deadlines(2026, "tok").shouldBeEmpty()
        status = 500
        shouldThrow<DeadlinesUnavailableException> { source().deadlines(2026, "tok") }
    }

    @Test
    fun `no token and an answer that is not of the contract's shape are unavailable`() {
        body = ENGINE_ANSWER
        shouldThrow<DeadlinesUnavailableException> { source().deadlines(2026, null) }
        seen.shouldBeEmpty()
        body = """{"deadlines":[{"ruleKey":"x"}]}"""
        shouldThrow<DeadlinesUnavailableException> { source().deadlines(2026, "tok") }
    }

    private companion object {
        /** The same answer from a pack with TX02: conditions, conditions of a service and amounts apart by date and payer. */
        const val CONDITIONAL_ANSWER = """
            {"taxYear":2026,"currency":"EUR","packVersion":"2026.2.0","packChecksum":"abc","nonWorkingDaysApplied":false,
             "deadlines":[
               {"ruleKey":"vies","title":{"bg":"V","en":"V"},"serviceKeys":["vies_monthly"],"entityKinds":["company"],
                "period":"2026-01","due":"2026-02-14","effectiveDue":"2026-02-16","moves":true,"once":false,"optional":true,
                "conditions":[{"fact":"eu_business_supplies","op":"eq","value":"true"}],"legalRef":"a","penalty":"late","verify":true},
               {"ruleKey":"other","title":{"bg":"O","en":"O"},"serviceKeys":["vies_monthly"],"entityKinds":["company"],
                "period":"2026-12","due":"2027-01-14","effectiveDue":"2027-01-14","moves":true,"once":true,"optional":false,
                "conditions":[],"legalRef":"a","penalty":"late","verify":true}],
             "obligations":[{"serviceKey":"vies_monthly","entityKinds":["company"],"deadlines":["vies"],"events":[],
               "conditions":[{"deadline":"vies","conditions":[{"fact":"individuals_paid","op":"eq","value":"true"}]}]}],
             "penalties":[{"key":"late","legalRef":"b","min":null,"max":"1.00","repeatMax":null,"convertedFrom":null,"verify":true,
               "amounts":[{"validTo":"2026-12-31","max":"5112.92","verify":true},
                          {"validFrom":"2027-01-01","entityKinds":["company"],"max":"10000.00","verify":false},
                          {"validFrom":"2027-01-01","entityKinds":["person"],"max":"5000.00","verify":true},
                          {"validFrom":"2027-01-01","who":{"bg":"у","en":"m"},"max":"90000.00","verify":true}]}]}
        """

        /** An excerpt of tax-engine's answer for 2026, shape as in contracts/openapi/tax-engine.yaml `Deadlines`. */
        const val ENGINE_ANSWER = """
            {"taxYear":2026,"currency":"EUR","packVersion":"2026.0.13","packChecksum":"abc","nonWorkingDaysApplied":false,
             "deadlines":[
               {"ruleKey":"vat_return_monthly","title":{"bg":"ДДС","en":"VAT return"},"serviceKeys":["vat_monthly"],
                "entityKinds":["company","sole_trader"],"period":"2026-01","due":"2026-02-14",
                "legalRef":"ЗДДС чл. 125, ал. 5","penalty":"vat_return_late","verify":true},
               {"ruleKey":"annual_personal_return","title":{"bg":"ГДД","en":"Annual return"},"serviceKeys":["personal_return"],
                "entityKinds":["person"],"period":"2026","due":"2027-04-30","legalRef":"ЗДДФЛ чл. 50, чл. 53, ал. 1",
                "penalty":null,"verify":true},
               {"ruleKey":"","title":{},"serviceKeys":[],"entityKinds":[],"period":"2026","due":"2027-04-30",
                "legalRef":"","penalty":null,"verify":false}],
             "obligations":[{"serviceKey":"vat_monthly","entityKinds":["company"],"deadlines":["vat_return_monthly"]}],
             "penalties":[{"key":"vat_return_late","legalRef":"ЗДДС чл. 179","min":null,"max":"5112.92","repeatMax":null,
                           "convertedFrom":null,"verify":true}]}
        """
    }
}
