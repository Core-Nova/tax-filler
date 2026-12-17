package bg.taxfiller.filing

import bg.taxfiller.filing.model.EngineJurisdiction
import bg.taxfiller.filing.model.JurisdictionList
import bg.taxfiller.filing.model.RegisteredJurisdiction
import bg.taxfiller.security.TestTokens
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.http.MediaType
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.ResultActionsDsl
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post
import java.util.UUID

/**
 * CY09: a case is opened in a jurisdiction of tax-engine's registry (request, else the default), refused in a closed or
 * unknown one, pinned to the registry's pack version and currency, and computed with that pin.
 */
@SpringBootTest(properties = ["taxfiller.filing.consumer-enabled=false"])
@AutoConfigureMockMvc
@Import(FilingTestBeans::class)
class CaseJurisdictionTest {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { FilingTestDatabase.url }
            registry.add("spring.flyway.default-schema") { FilingTestDatabase.schema }
        }
    }

    @Autowired lateinit var mvc: MockMvc

    @Autowired lateinit var tokens: TestTokens

    @Autowired lateinit var json: ObjectMapper

    @Autowired lateinit var jdbc: JdbcClient

    @Autowired lateinit var engine: FakeEngine

    @Autowired lateinit var registry: FakeJurisdictions

    @AfterEach
    fun reset() {
        registry.reset()
        engine.reset()
    }

    private fun bearer(userId: String) = "Bearer ${tokens.user(userId)}"

    private fun create(
        userId: String,
        body: String,
    ): ResultActionsDsl =
        mvc.post("/v1/cases") {
            header("Authorization", bearer(userId))
            contentType = MediaType.APPLICATION_JSON
            content = body
        }

    private fun created(
        userId: String,
        body: String,
    ): JsonNode =
        json.readTree(
            create(userId, body)
                .andExpect { status { isOk() } }
                .andReturn()
                .response.contentAsString,
        )

    private fun row(id: String): Map<String, Any?> =
        jdbc
            .sql("select country, tax_year, currency, pack_version, workspace_id, kind from tax_case where id = ?::uuid")
            .param(id)
            .query()
            .singleRow()

    private fun insertCase(
        owner: String,
        taxYear: Int,
        currency: String,
        packVersion: String?,
    ): String {
        val id = UUID.randomUUID()
        jdbc
            .sql("insert into tax_case (id, taxpayer_id, tax_year, currency, pack_version) values (?, ?::uuid, ?, ?, ?)")
            .params(id, owner, taxYear, currency, packVersion)
            .update()
        return id.toString()
    }

    @Test
    fun `without a country or year the case opens in the registry's default and is pinned to its pack`() {
        val case = created(UUID.randomUUID().toString(), "{}")
        case["country"].asText() shouldBe "BG"
        case["taxYear"].asInt() shouldBe 2026
        case["kind"].asText() shouldBe "original"
        case["jurisdiction"]["country"].asText() shouldBe "BG"
        case["jurisdiction"]["taxYear"].asInt() shouldBe 2026
        case["jurisdiction"]["packVersion"].asText() shouldBe "test"
        case["jurisdiction"]["currency"].asText() shouldBe "EUR"
        val stored = row(case["id"].asText())
        stored["country"] shouldBe "BG"
        stored["pack_version"] shouldBe "test"
        stored["workspace_id"] shouldBe null
    }

    @Test
    fun `a named country and year are used and the country is read in any case`() {
        val user = UUID.randomUUID().toString()
        val first = created(user, """{"country":"bg","taxYear":2026}""")
        created(user, """{"taxYear":2026}""")["id"].asText() shouldBe first["id"].asText()
        created(user, """{"country":"BG"}""")["id"].asText() shouldBe first["id"].asText()
    }

    @Test
    fun `a closed year takes no new case but its existing case is still returned`() {
        val user = UUID.randomUUID().toString()
        create(user, """{"country":"BG","taxYear":2025}""").andExpect {
            status { isConflict() }
            jsonPath("$.code") { value("jurisdiction_not_open") }
        }
        jdbc
            .sql("select count(*) from tax_case where taxpayer_id = ?::uuid")
            .param(user)
            .query(Int::class.java)
            .single() shouldBe 0
        val old = insertCase(user, 2025, "BGN", "2025.1.0")
        created(user, """{"taxYear":2025}""")["id"].asText() shouldBe old
    }

    @Test
    fun `an unknown or malformed country and a year without a pack are refused`() {
        val user = UUID.randomUUID().toString()
        for (body in listOf("""{"country":"DE","taxYear":2026}""", """{"country":"BGR"}""")) {
            create(user, body).andExpect {
                status { isBadRequest() }
                jsonPath("$.code") { value("jurisdiction_not_supported") }
            }
        }
        create(user, """{"country":"BG","taxYear":2019}""").andExpect {
            status { isBadRequest() }
            jsonPath("$.code") { value("tax_year_not_supported") }
        }
    }

    @Test
    fun `nothing open and no year named is jurisdiction_not_open`() {
        registry.list = JurisdictionList(listOf(RegisteredJurisdiction("BG", 2025, "2025.1.0", "closed", "BGN")), null)
        create(UUID.randomUUID().toString(), "{}").andExpect {
            status { isConflict() }
            jsonPath("$.code") { value("jurisdiction_not_open") }
        }
    }

    @Test
    fun `a new case takes the registry entry's currency and version, not a built-in rule`() {
        registry.list =
            JurisdictionList(
                listOf(
                    RegisteredJurisdiction("BG", 2026, "2026.0.17", "open", "EUR"),
                    RegisteredJurisdiction("BG", 2027, "2027.0.1", "open", "EUR"),
                ),
                EngineJurisdiction("BG", 2027),
            )
        val case = created(UUID.randomUUID().toString(), "{}")
        case["taxYear"].asInt() shouldBe 2027
        case["jurisdiction"]["packVersion"].asText() shouldBe "2027.0.1"
    }

    @Test
    fun `a registry that cannot be read is a clear 503 and nothing is stored, an existing named case still opens`() {
        val user = UUID.randomUUID().toString()
        val existing = created(user, """{"country":"BG","taxYear":2026}""")["id"].asText()
        registry.down = true
        val other = UUID.randomUUID().toString()
        create(other, """{"taxYear":2026}""").andExpect {
            status { isServiceUnavailable() }
            jsonPath("$.code") { value("engine_unavailable") }
        }
        jdbc
            .sql("select count(*) from tax_case where taxpayer_id = ?::uuid")
            .param(other)
            .query(Int::class.java)
            .single() shouldBe 0
        val calls = registry.calls.get()
        created(user, """{"country":"BG","taxYear":2026}""")["id"].asText() shouldBe existing
        registry.calls.get() shouldBe calls
    }

    @Test
    fun `the computation is asked with the pinned version and a result of another version carries a notice`() {
        val user = UUID.randomUUID().toString()
        val id = created(user, "{}")["id"].asText()
        mvc.get("/v1/cases/$id/computation") { header("Authorization", bearer(user)) }.andExpect {
            status { isOk() }
            jsonPath("$.rulePackVersion") { value("test") }
            jsonPath("$.pinnedPackVersion") { value("test") }
            jsonPath("$.packNotice") { doesNotExist() }
        }
        engine.lastInput?.packVersion shouldBe "test"

        // the engine now serves another version: the result is kept with the version that produced it, flagged
        val second = UUID.randomUUID().toString()
        val pinned = created(second, "{}")["id"].asText()
        engine.packVersion = "2026.9.9"
        mvc.get("/v1/cases/$pinned/computation") { header("Authorization", bearer(second)) }.andExpect {
            status { isOk() }
            jsonPath("$.rulePackVersion") { value("2026.9.9") }
            jsonPath("$.pinnedPackVersion") { value("test") }
            jsonPath("$.packNotice") { value("pack_version_not_served") }
        }
        engine.lastInput?.packVersion shouldBe "test"
        row(pinned)["pack_version"] shouldBe "test"
    }

    @Test
    fun `a case from before the pin is pinned by its next interview step and keeps that pin`() {
        val user = UUID.randomUUID().toString()
        val id = insertCase(user, 2026, "EUR", null)
        engine.packVersion = "2026.0.16"
        mvc.get("/v1/cases/$id/interview") { header("Authorization", bearer(user)) }.andExpect { status { isOk() } }
        row(id)["pack_version"] shouldBe "2026.0.16"
        engine.packVersion = "2026.0.17"
        mvc.get("/v1/cases/$id/interview") { header("Authorization", bearer(user)) }.andExpect {
            jsonPath("$.case.jurisdiction.packVersion") { value("2026.0.16") }
        }
        row(id)["pack_version"] shouldBe "2026.0.16"
    }

    @Test
    fun `one original per taxpayer, country and year`() {
        val user = UUID.randomUUID().toString()
        insertCase(user, 2026, "EUR", "test")
        runCatching { insertCase(user, 2026, "EUR", "test") }.isFailure shouldBe true
    }
}
