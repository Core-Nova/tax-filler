package bg.taxfiller.engine

import bg.taxfiller.engine.client.BundleStore
import bg.taxfiller.engine.model.PackFiles
import bg.taxfiller.engine.rules.PackBundles
import bg.taxfiller.engine.rules.PackChecksum
import bg.taxfiller.engine.rules.PackHeaders
import bg.taxfiller.engine.rules.PackPaths
import bg.taxfiller.security.Role
import bg.taxfiller.security.TestTokens
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import io.kotest.matchers.collections.shouldContain
import io.kotest.matchers.collections.shouldNotContain
import io.kotest.matchers.ints.shouldBeGreaterThan
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Import
import org.springframework.context.annotation.Primary
import org.springframework.http.MediaType
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.ResultActionsDsl
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post
import java.io.ByteArrayOutputStream
import java.util.Base64
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream

/** The bundle store in memory: what the registry would have written to S3. */
class MemoryBundleStore : BundleStore {
    val objects = ConcurrentHashMap<String, ByteArray>()

    override fun put(
        key: String,
        bytes: ByteArray,
    ) {
        objects.putIfAbsent(key, bytes)
    }

    override fun get(key: String): ByteArray? = objects[key]
}

@TestConfiguration
class MemoryBundleConfig {
    @Bean
    @Primary
    fun memoryBundleStore(): MemoryBundleStore = MemoryBundleStore()
}

/**
 * The pack registry (CY07) end to end, in a schema of its own: the image pack is registered open at start and listed;
 * publishing and status changes wait for a second admin; bundles go to the store under their checksum. Serving by
 * status is [PackServingGateTest].
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(EngineTokenConfig::class, MemoryBundleConfig::class)
class PackRegistryTest {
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

    @Autowired lateinit var store: MemoryBundleStore

    @Autowired lateinit var jdbc: JdbcClient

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

    private fun registry(): JsonNode = body(mvc.get("/v1/admin/packs") { header("Authorization", admin(adminA)) })

    private fun packId(version: String): String = registry()["packs"].first { it["packVersion"].asText() == version }["id"].asText()

    private fun imageVersion(): String = PackHeaders.load(PackPaths.of(2026)).version

    private fun publishReleased(
        version: String,
        by: String,
    ): JsonNode =
        body(
            post("/v1/admin/packs/releases", admin(by), """{"country":"BG","taxYear":2026,"packVersion":"$version"}""")
                .andExpect { status { isCreated() } },
        )

    private fun approve(
        changeId: String,
        by: String,
    ) = post("/v1/admin/packs/changes/$changeId/approve", admin(by))

    private fun requestStatus(
        packId: String,
        status: String,
        by: String,
    ) = post("/v1/admin/packs/$packId/status", admin(by), """{"status":"$status"}""")

    private fun interview() = post("/v1/BG/2026/interview/next", user(), """{"answers":{}}""")

    @Test
    fun `the image pack is registered open at start and listed with its header and as the default`() {
        val pack = registry()["packs"].first { it["packVersion"].asText() == imageVersion() }
        pack["status"].asText() shouldBe "open"
        pack["source"].asText() shouldBe "image"
        pack["served"].asBoolean() shouldBe true
        pack["checksum"].asText() shouldBe PackChecksum.of(PackPaths.of(2026))
        mvc.get("/v1/jurisdictions") { header("Authorization", user()) }.andExpect {
            status { isOk() }
            jsonPath("$.jurisdictions[?(@.taxYear == 2026)].country") { value("BG") }
            jsonPath("$.jurisdictions[?(@.taxYear == 2026)].status") { value("open") }
            jsonPath("$.jurisdictions[?(@.taxYear == 2026)].currency") { value("EUR") }
            jsonPath("$.jurisdictions[?(@.taxYear == 2026)].languages[0]") { value("bg") }
            // CY20: tax year 2025 is open too, for late returns, in leva
            jsonPath("$.jurisdictions[?(@.taxYear == 2025)].status") { value("open") }
            jsonPath("$.jurisdictions[?(@.taxYear == 2025)].currency") { value("BGN") }
            jsonPath("$.default.country") { value("BG") }
            jsonPath("$.default.taxYear") { value(2026) }
        }
        mvc.get("/v1/jurisdictions").andExpect { status { isUnauthorized() } }
    }

    @Test
    fun `only an admin reaches the registry, and every admin call is a decision record in the outbox`() {
        mvc.get("/v1/admin/packs") { header("Authorization", user()) }.andExpect { status { isForbidden() } }
        val before = jdbc.sql("select count(*) from outbox_event where subject = 'audit.decision.v1'").query(Int::class.java).single()
        registry()["released"].map { it["packVersion"].asText() } shouldNotContain imageVersion()
        val after = jdbc.sql("select count(*) from outbox_event where subject = 'audit.decision.v1'").query(Int::class.java).single()
        after shouldBeGreaterThan before
    }

    @Test
    fun `publishing a released version stores its bundle and waits for a second admin`() {
        val change = publishReleased("2026.0.15", adminA)
        change["state"].asText() shouldBe "pending"
        change["kind"].asText() shouldBe "publish"
        change["fromStatus"].asText() shouldBe "draft"
        change["toStatus"].asText() shouldBe "open"
        val checksum = PackBundles.manifest(PackPaths.of(2026))["2026.0.15"]
        store.objects.keys shouldContain "BG/2026/2026.0.15/$checksum.zip"
        PackBundles.checksum(PackBundles.unzip(store.objects["BG/2026/2026.0.15/$checksum.zip"]!!)) shouldBe checksum

        val changeId = change["id"].asText()
        approve(changeId, adminA).andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value("second_admin_required") }
        }
        requestStatus(change["packId"].asText(), "retired", adminB).andExpect {
            status { isConflict() }
            jsonPath("$.code") { value("pack_change_pending") }
        }
        approve(changeId, adminB).andExpect {
            status { isOk() }
            jsonPath("$.state") { value("approved") }
            jsonPath("$.decidedBy") { value(adminB) }
        }
        approve(changeId, adminB).andExpect { jsonPath("$.code") { value("pack_change_not_pending") } }
        val pack = registry()["packs"].first { it["packVersion"].asText() == "2026.0.15" }
        pack["status"].asText() shouldBe "open"
        pack["source"].asText() shouldBe "bundle"
        pack["served"].asBoolean() shouldBe false
        pack["publishedBy"].asText() shouldBe adminA
        pack["approvedBy"].asText() shouldBe adminB
        post("/v1/admin/packs/releases", admin(adminA), """{"country":"BG","taxYear":2026,"packVersion":"2026.0.15"}""")
            .andExpect { jsonPath("$.code") { value("pack_version_exists") } }
    }

    @Test
    fun `a released version that does not exist and a country without packs are refused`() {
        post("/v1/admin/packs/releases", admin(adminA), """{"country":"BG","taxYear":2026,"packVersion":"2026.9.9"}""")
            .andExpect { jsonPath("$.code") { value("pack_version_not_released") } }
        post("/v1/admin/packs/releases", admin(adminA), """{"country":"XQ","taxYear":2026,"packVersion":"1"}""")
            .andExpect { jsonPath("$.code") { value("jurisdiction_not_supported") } }
    }

    @Test
    fun `an uploaded bundle is checked, registered once, and the requester may withdraw it`() {
        val version = "2026.0.15-upload"
        val upload = Base64.getEncoder().encodeToString(PackBundles.zip(variant(version)))
        val change = body(post("/v1/admin/packs/uploads", admin(adminA), """{"bundle":"$upload"}""").andExpect { status { isCreated() } })
        change["packVersion"].asText() shouldBe version
        post("/v1/admin/packs/uploads", admin(adminB), """{"bundle":"$upload"}""")
            .andExpect { jsonPath("$.code") { value("pack_version_exists") } }
        post("/v1/admin/packs/changes/${change["id"].asText()}/reject", admin(adminA)).andExpect {
            status { isOk() }
            jsonPath("$.state") { value("rejected") }
        }
        registry()["packs"].first { it["packVersion"].asText() == version }["status"].asText() shouldBe "draft"
    }

    @Test
    fun `a bundle that is not a pack is 422 pack_bundle_invalid`() {
        val bad =
            listOf(
                "not base64!",
                Base64.getEncoder().encodeToString("not a zip".toByteArray()),
                zipOf("../pack.yaml" to "x"),
                zipOf("questions.yaml" to "version: '1'"),
            )
        bad.forEach { bundle ->
            post("/v1/admin/packs/uploads", admin(adminA), """{"bundle":"$bundle"}""").andExpect {
                status { isUnprocessableEntity() }
                jsonPath("$.code") { value("pack_bundle_invalid") }
            }
        }
    }

    @Test
    fun `status transitions are validated and dates must be in order`() {
        val upload = Base64.getEncoder().encodeToString(PackBundles.zip(variant("2026.0.15-status")))
        val change = body(post("/v1/admin/packs/uploads", admin(adminA), """{"bundle":"$upload"}""").andExpect { status { isCreated() } })
        val packId = change["packId"].asText()
        post("/v1/admin/packs/changes/${change["id"].asText()}/reject", admin(adminB)).andExpect { status { isOk() } }
        requestStatus(packId, "closed", adminA).andExpect {
            status { isConflict() }
            jsonPath("$.code") { value("pack_status_transition_invalid") }
        }
        requestStatus(packId, "sideways", adminA).andExpect { jsonPath("$.code") { value("pack_status_invalid") } }
        post(
            "/v1/admin/packs/$packId/status",
            admin(adminA),
            """{"status":"open","opensAt":"2027-02-01T00:00:00Z","closesAt":"2027-01-01T00:00:00Z"}""",
        ).andExpect {
            status { isBadRequest() }
            jsonPath("$.code") { value("pack_dates_invalid") }
        }
        val retire = body(requestStatus(packId, "retired", adminA).andExpect { status { isCreated() } })
        approve(retire["id"].asText(), adminB).andExpect { status { isOk() } }
        requestStatus(packId, "open", adminA).andExpect { jsonPath("$.code") { value("pack_status_transition_invalid") } }
    }

    /** The released 2026.0.15 pack under another version (pack.yaml and questions.yaml), as an upload would bring it. */
    private fun variant(version: String): PackFiles {
        val files = PackBundles.released(PackPaths.of(2026), "2026.0.15").files.toMutableMap()
        listOf("pack.yaml", "questions.yaml").forEach { name ->
            files[name] =
                files
                    .getValue(name)
                    .toString(Charsets.UTF_8)
                    .replace("version: '2026.0.15'", "version: '$version'")
                    .toByteArray()
        }
        return PackFiles(files)
    }

    private fun zipOf(vararg files: Pair<String, String>): String {
        val out = ByteArrayOutputStream()
        ZipOutputStream(out).use { zip ->
            files.forEach { (name, text) ->
                zip.putNextEntry(ZipEntry(name))
                zip.write(text.toByteArray())
                zip.closeEntry()
            }
        }
        return Base64.getEncoder().encodeToString(out.toByteArray())
    }
}
