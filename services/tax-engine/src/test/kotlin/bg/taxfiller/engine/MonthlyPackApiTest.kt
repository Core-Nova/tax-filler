package bg.taxfiller.engine

import bg.taxfiller.engine.model.VatReturnOptions
import bg.taxfiller.engine.payroll.PayrollFixtures
import bg.taxfiller.engine.vat.ContractShape
import bg.taxfiller.engine.vat.VatFixtures
import bg.taxfiller.security.Role
import bg.taxfiller.security.TestTokens
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContain
import io.kotest.matchers.collections.shouldNotContain
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.MethodOrderer
import org.junit.jupiter.api.Order
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestMethodOrder
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.http.MediaType
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.ResultActionsDsl
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post
import java.math.BigDecimal
import java.time.LocalDate
import java.util.UUID

/**
 * TX26 over HTTP, in a schema of its own because the last test retires the pack: BG/2027 is a draft that computes the months
 * of 2027 and keeps the year closed for people.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(EngineTokenConfig::class, MemoryBundleConfig::class)
@TestMethodOrder(MethodOrderer.OrderAnnotation::class)
class MonthlyPackApiTest {
    companion object {
        private val schema = EngineTestDatabase.fresh()

        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { EngineTestDatabase.url(schema) }
            registry.add("spring.flyway.default-schema") { schema }
        }
    }

    @Autowired lateinit var mvc: MockMvc

    @Autowired lateinit var tokens: TestTokens

    @Autowired lateinit var json: ObjectMapper

    private val adminA = UUID.randomUUID().toString()
    private val adminB = UUID.randomUUID().toString()

    private fun admin(id: String) = "Bearer ${tokens.user(id, setOf(Role.ADMIN))}"

    private fun user() = "Bearer ${tokens.user("user-1")}"

    private fun get(
        path: String,
        auth: String = user(),
    ) = mvc.get(path) { header("Authorization", auth) }

    private fun post(
        path: String,
        body: Any,
        auth: String = user(),
    ): ResultActionsDsl =
        mvc.post(path) {
            header("Authorization", auth)
            contentType = MediaType.APPLICATION_JSON
            content = body as? String ?: json.writeValueAsString(body)
        }

    private fun ResultActionsDsl.body(): JsonNode {
        andExpect { status { is2xxSuccessful() } }
        return json.readTree(andReturn().response.contentAsByteArray)
    }

    private fun ResultActionsDsl.notOpen() =
        andExpect {
            status { isConflict() }
            jsonPath("$.code") { value("jurisdiction_not_open") }
        }

    private fun registered(): JsonNode = get("/v1/admin/packs", admin(adminA)).body()["packs"].single { it["taxYear"].asInt() == 2027 }

    private val vatMonth =
        VatFixtures
            .month(
                listOf(VatFixtures.sale().copy(documentDate = LocalDate.of(2027, 1, 20))),
                listOf(VatFixtures.purchase().copy(documentDate = LocalDate.of(2027, 1, 12))),
            ).copy(period = "2027-01", asOf = LocalDate.of(2027, 2, 5))

    @Test
    fun `a VAT month of January 2027 is computed and gives its files`() {
        val body = post("/v1/BG/2027/vat/returns/compute", vatMonth).body()
        ContractShape.problems("VatReturn", body).shouldBeEmpty()
        body["packVersion"].asText().startsWith("2027.") shouldBe true
        body["blocked"].asBoolean() shouldBe false
        post("/v1/BG/2027/vat/returns/files", vatMonth).body()["files"].size() shouldBe 3
    }

    @Test
    fun `the refund ground that ended with 2026 is refused in January 2027`() {
        val refund = vatMonth.copy(options = VatReturnOptions(enteredCells = mapOf("82" to BigDecimal("10.00"))))
        val findings = post("/v1/BG/2027/vat/returns/compute", refund).body()["findings"]
        findings.filter { it["cell"].asText() == "82" }.map { it["code"].asText() } shouldContain "refund.cells"
    }

    @Test
    fun `a payroll month of January 2027 is computed and its declarations check the numbers of people`() {
        val month = PayrollFixtures.month.copy(period = "2027-01")
        val body = post("/v1/BG/2027/payroll/compute", month).body()
        ContractShape.problems("PayrollResult", body).shouldBeEmpty()
        body["notChecked"].map { it["key"].asText() } shouldContain "monthly_child_relief"
        val layout = get("/v1/BG/2027/payroll/layout").body()
        ContractShape.problems("PayrollLayout", layout).shouldBeEmpty()
        layout["periods"].single()["minimumHourlyWage"].asText() shouldBe "3.98"
        // the number is nobody's and fails the check digits: they are the country's, not the year's
        val declarations = PayrollFixtures.declarations(PayrollFixtures.entry(payroll = month))
        val findings = post("/v1/BG/2027/payroll/declarations", declarations).body()["findings"]
        findings.map { it["code"].asText() } shouldContain "D1-01"
    }

    @Test
    fun `the deadlines of 2027 are served and the year is closed for people`() {
        get("/v1/BG/2027/deadlines").body()["deadlines"].map { it["period"].asText() }.containsAll(
            (1..12).map { "2027-%02d".format(it) },
        ) shouldBe true
        val term = get("/v1/BG/2027/deadlines/events/vat_registration_buildings?date=2027-03-20").body()
        term["due"].asText() shouldBe "2027-03-13"
        get("/v1/BG/2027/questions").notOpen()
        get("/v1/BG/2027/pack").notOpen()
        get("/v1/BG/2027/obligation-questions").notOpen()
        post("/v1/BG/2027/interview/next", """{"answers":{}}""").notOpen()
        post("/v1/BG/2027/compute", """{"answers":{}}""").notOpen()
        post("/v1/2027/interview/next", """{"answers":{}}""").notOpen()
        get("/v1/jurisdictions").body()["jurisdictions"].map { it["taxYear"].asInt() } shouldNotContain 2027
    }

    @Test
    @Order(Int.MAX_VALUE)
    fun `the registry holds it as a draft that cannot be opened, only retired`() {
        val pack = registered()
        pack["status"].asText() shouldBe "draft"
        val path = "/v1/admin/packs/${pack["id"].asText()}/status"
        post(path, """{"status":"open"}""", admin(adminA)).andExpect {
            status { isConflict() }
            jsonPath("$.code") { value("pack_status_transition_invalid") }
        }
        val change = post(path, """{"status":"retired"}""", admin(adminA)).body()["id"].asText()
        get("/v1/BG/2027/payroll/layout").andExpect { status { isOk() } }
        mvc.post("/v1/admin/packs/changes/$change/approve") { header("Authorization", admin(adminB)) }.andExpect { status { isOk() } }
        get("/v1/BG/2027/payroll/layout").notOpen()
        post("/v1/BG/2027/vat/returns/compute", vatMonth).notOpen()
    }
}
