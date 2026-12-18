package bg.taxfiller.engine

import bg.taxfiller.engine.rules.PackHeaders
import bg.taxfiller.engine.rules.PackPaths
import bg.taxfiller.security.Role
import bg.taxfiller.security.TestTokens
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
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
import java.util.UUID

/**
 * Serving by registry status (CY07), in a schema of its own because it closes and retires BG 2026: a closed year is
 * still served (existing cases, reprints) but is no default; a retired one answers 409 `jurisdiction_not_open` on every
 * pack path, the deprecated year alias included, while the deadline calendar stays readable and an unknown country
 * stays 404.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(EngineTokenConfig::class, MemoryBundleConfig::class)
class PackServingGateTest {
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

    private val json = ObjectMapper()
    private val adminA = UUID.randomUUID().toString()
    private val adminB = UUID.randomUUID().toString()

    private fun admin(id: String) = "Bearer ${tokens.user(id, setOf(Role.ADMIN))}"

    private fun user() = "Bearer ${tokens.user(UUID.randomUUID().toString())}"

    private fun post(
        path: String,
        auth: String,
        body: String = "{}",
    ) = mvc.post(path) {
        header("Authorization", auth)
        contentType = MediaType.APPLICATION_JSON
        content = body
    }

    private fun body(result: ResultActionsDsl): JsonNode = json.readTree(result.andReturn().response.contentAsString)

    private fun imageId(): String {
        val version = PackHeaders.load(PackPaths.of(2026)).version
        val packs = body(mvc.get("/v1/admin/packs") { header("Authorization", admin(adminA)) })["packs"]
        return packs.first { it["packVersion"].asText() == version }["id"].asText()
    }

    private fun changeStatus(
        packId: String,
        status: String,
    ) {
        val change =
            body(post("/v1/admin/packs/$packId/status", admin(adminA), """{"status":"$status"}""").andExpect { status { isCreated() } })
        post("/v1/admin/packs/changes/${change["id"].asText()}/approve", admin(adminB)).andExpect { status { isOk() } }
    }

    private fun interview() = post("/v1/BG/2026/interview/next", user(), """{"answers":{}}""")

    @Test
    fun `a closed year is still served, a retired one is not, and deadlines stay readable`() {
        val imageId = imageId()
        interview().andExpect { status { isOk() } }

        changeStatus(imageId, "closed")
        interview().andExpect { status { isOk() } }
        mvc.get("/v1/jurisdictions") { header("Authorization", user()) }.andExpect {
            jsonPath("$.jurisdictions[?(@.taxYear == 2026)].status") { value("closed") }
            // the default is the newest open year of the country: 2025 (CY20) once 2026 is closed
            jsonPath("$.default.taxYear") { value(2025) }
        }

        changeStatus(imageId, "retired")
        interview().andExpect {
            status { isConflict() }
            jsonPath("$.code") { value("jurisdiction_not_open") }
        }
        post("/v1/2026/interview/next", user(), """{"answers":{}}""").andExpect { jsonPath("$.code") { value("jurisdiction_not_open") } }
        post("/v1/BG/2026/compute", user(), """{"answers":{}}""").andExpect { status { isConflict() } }
        mvc.get("/v1/BG/2026/pack") { header("Authorization", user()) }.andExpect { status { isConflict() } }
        mvc.get("/v1/BG/2026/deadlines") { header("Authorization", user()) }.andExpect { status { isOk() } }
        mvc.get("/v1/XQ/2026/questions") { header("Authorization", user()) }.andExpect {
            status { isNotFound() }
            jsonPath("$.code") { value("jurisdiction_not_supported") }
        }
        // a retired year is no longer listed; BG/2025 (CY20) still is
        body(mvc.get("/v1/jurisdictions") { header("Authorization", user()) })["jurisdictions"].map { it["taxYear"].asInt() } shouldBe
            listOf(2025)
    }
}
