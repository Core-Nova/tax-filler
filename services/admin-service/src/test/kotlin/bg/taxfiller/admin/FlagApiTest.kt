package bg.taxfiller.admin

import bg.taxfiller.admin.service.FlagChangePublisher
import bg.taxfiller.flags.client.SnapshotParser
import bg.taxfiller.flags.registry.FlagRegistry
import bg.taxfiller.security.Role
import bg.taxfiller.security.Scopes
import bg.taxfiller.security.TestTokens
import io.kotest.matchers.shouldBe
import org.hamcrest.Matchers.hasSize
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.http.MediaType
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.ResultActionsDsl
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.put

@SpringBootTest(properties = ["taxfiller.admin.nats.enabled=false"])
@AutoConfigureMockMvc
@Import(TestBeans::class)
class FlagApiTest {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) = databaseProperties(registry)
    }

    @Autowired lateinit var mvc: MockMvc

    @Autowired lateinit var tokens: TestTokens

    @Autowired lateinit var jdbc: JdbcTemplate

    @Autowired lateinit var publisher: FlagChangePublisher

    // every flag of flags/registry.yaml is listed; counted from the registry so a new flag needs no test edit
    @Autowired lateinit var registry: FlagRegistry

    private val capture get() = publisher as CapturingPublisher

    private val admin get() = tokens.user("admin-1", setOf(Role.TAX_USER, Role.ADMIN))
    private val reader get() = tokens.service("taxfiller-bff-service", setOf(Scopes.FLAGS_READ), ADMIN_AUDIENCE)

    @BeforeEach
    fun clean() {
        jdbc.update("delete from flag_value")
        jdbc.update("delete from flag_history")
        capture.events.clear()
    }

    private fun snapshot(
        token: String = reader,
        query: String = "",
    ) = mvc.get("/v1/flags/snapshot$query") { header("Authorization", "Bearer $token") }

    private fun put(
        key: String,
        body: String,
        token: String = admin,
        query: String = "",
    ): ResultActionsDsl =
        mvc.put("/v1/admin/flags/$key$query") {
            header("Authorization", "Bearer $token")
            contentType = MediaType.APPLICATION_JSON
            content = body
        }

    @Test
    fun `the snapshot needs a token`() {
        mvc.get("/v1/flags/snapshot").andExpect { status { isUnauthorized() } }
    }

    @Test
    fun `the snapshot needs the flags read scope, a user or an admin is not enough`() {
        snapshot(tokens.user("user-1")).andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value("service_token_required") }
        }
        snapshot(admin).andExpect { status { isForbidden() } }
        snapshot(tokens.service("svc", setOf("something:else"), ADMIN_AUDIENCE)).andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value("service_scope_required") }
        }
        // P06: a flags token fetched for another service is not a token here at all
        snapshot(tokens.service("svc", setOf(Scopes.FLAGS_READ), "identity-service")).andExpect { status { isUnauthorized() } }
    }

    @Test
    fun `the snapshot lists every registry flag with its definition and no override at first`() {
        snapshot().andExpect {
            status { isOk() }
            jsonPath("$.environment") { value("dev") }
            jsonPath("$.revision") { value(0) }
            jsonPath("$.flags", hasSize<Any>(registry.definitions.size))
            jsonPath("$.flags[?(@.key=='questionnaire.guide')].default") { value(true) }
            jsonPath("$.flags[?(@.key=='email.reminders')].client") { value(false) }
            jsonPath("$.flags[?(@.key=='documents.qr_handoff')].rule") { value(null) }
            jsonPath("$.flags[?(@.key=='documents.qr_handoff')].type") { value("boolean") }
        }
    }

    @Test
    fun `an unknown environment is refused`() {
        snapshot(query = "?environment=moon").andExpect {
            status { isBadRequest() }
            jsonPath("$.code") { value("unknown_environment") }
        }
    }

    @Test
    fun `an admin changes a flag, the snapshot shows it, history records who and when, an event is published`() {
        put("documents.qr_handoff", """{"everyone":false,"percentage":25,"allowList":["u-2","u-1"],"roles":["ACCOUNTANT"]}""")
            .andExpect { status { isNoContent() } }

        val body =
            snapshot()
                .andExpect { status { isOk() } }
                .andReturn()
                .response.contentAsString
        val parsed = SnapshotParser().parse(body)
        val rule = parsed.find("documents.qr_handoff")!!.rule!!
        rule.percentage shouldBe 25
        rule.allowList shouldBe setOf("u-1", "u-2")
        rule.roles shouldBe setOf("ACCOUNTANT")
        (parsed.revision > 0) shouldBe true

        mvc.get("/v1/admin/flags/documents.qr_handoff/history") { header("Authorization", "Bearer $admin") }.andExpect {
            status { isOk() }
            jsonPath("$", hasSize<Any>(1))
            jsonPath("$[0].changedBy") { value("admin-1") }
            jsonPath("$[0].oldRule") { value(null) }
            jsonPath("$[0].newRule.percentage") { value(25) }
            jsonPath("$[0].changedAt") { exists() }
        }
        capture.events.map { it.flagKey to it.environment } shouldBe listOf("documents.qr_handoff" to "dev")
        capture.events.single().revision shouldBe parsed.revision
    }

    @Test
    fun `a second change keeps the first in the history as the old rule`() {
        put("documents.qr_handoff", """{"everyone":true}""").andExpect { status { isNoContent() } }
        put("documents.qr_handoff", """{"everyone":false,"percentage":10}""").andExpect { status { isNoContent() } }
        mvc.get("/v1/admin/flags/documents.qr_handoff/history") { header("Authorization", "Bearer $admin") }.andExpect {
            jsonPath("$", hasSize<Any>(2))
            jsonPath("$[0].oldRule.everyone") { value(true) }
            jsonPath("$[0].newRule.percentage") { value(10) }
            jsonPath("$[1].newRule.everyone") { value(true) }
        }
        jdbc.queryForObject("select count(*) from flag_value", Int::class.java) shouldBe 1
    }

    @Test
    fun `values are kept per environment`() {
        put("accountant.network", """{"everyone":true}""", query = "?environment=staging").andExpect { status { isNoContent() } }
        val dev = SnapshotParser().parse(snapshot().andReturn().response.contentAsString)
        val staging = SnapshotParser().parse(snapshot(query = "?environment=staging").andReturn().response.contentAsString)
        dev.find("accountant.network")!!.rule shouldBe null
        staging.find("accountant.network")!!.rule!!.everyone shouldBe true
        capture.events.single().environment shouldBe "staging"
    }

    @Test
    fun `an unknown key is refused and nothing is stored`() {
        put("no.such_flag", """{"everyone":true}""").andExpect {
            status { isNotFound() }
            jsonPath("$.code") { value("flag_not_found") }
        }
        jdbc.queryForObject("select count(*) from flag_value", Int::class.java) shouldBe 0
        capture.events.size shouldBe 0
    }

    @Test
    fun `only an admin may change flags`() {
        put("documents.qr_handoff", """{"everyone":true}""", token = tokens.user("user-1")).andExpect { status { isForbidden() } }
        put("documents.qr_handoff", """{"everyone":true}""", token = reader).andExpect { status { isForbidden() } }
        put("documents.qr_handoff", """{"everyone":true}""", token = tokens.user("acc-1", setOf(Role.ACCOUNTANT)))
            .andExpect { status { isForbidden() } }
        mvc
            .put("/v1/admin/flags/documents.qr_handoff") {
                contentType = MediaType.APPLICATION_JSON
                content = """{"everyone":true}"""
            }.andExpect { status { isUnauthorized() } }
        capture.events.size shouldBe 0
    }

    @Test
    fun `every staff decision, allowed or refused, is written to the outbox as a decision record`() {
        jdbc.update("delete from outbox_event")
        put("documents.qr_handoff", """{"everyone":true}""").andExpect { status { isNoContent() } }
        put("documents.qr_handoff", """{"everyone":true}""", token = tokens.user("user-1")).andExpect { status { isForbidden() } }
        val rows =
            jdbc.queryForList(
                "select payload->>'result' || ' ' || coalesce(payload->>'bundle', '-') || ' ' || coalesce(payload->>'reason', '-') " +
                    "from outbox_event where subject = 'audit.decision.v1' and payload->>'permission' = 'admin.flags.write' order by created_at",
                String::class.java,
            )
        rows shouldBe listOf("allow ADMIN -", "deny - staff_role_required")
    }

    @Test
    fun `only an admin may list flags or read history`() {
        mvc.get("/v1/admin/flags") { header("Authorization", "Bearer ${tokens.user("user-1")}") }.andExpect { status { isForbidden() } }
        // a token with an actor never gets a staff permission (staff only without actor), nor does staff without a second factor
        val delegated = tokens.delegated("client-1", "acc-1", setOf("case:read"), setOf(2026))
        mvc.get("/v1/admin/flags") { header("Authorization", "Bearer $delegated") }.andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value("staff_role_required") }
        }
        val noOtp = tokens.withAmr("admin-2", setOf(Role.ADMIN), listOf("pwd"))
        mvc.get("/v1/admin/flags") { header("Authorization", "Bearer $noOtp") }.andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value("second_factor_required") }
        }
        mvc
            .get(
                "/v1/admin/flags/documents.qr_handoff/history",
            ) { header("Authorization", "Bearer $reader") }
            .andExpect { status { isForbidden() } }
    }

    @Test
    fun `rules that make no sense are refused`() {
        val cases =
            mapOf(
                """{"percentage":101}""" to "percentage_out_of_range",
                """{"percentage":-1}""" to "percentage_out_of_range",
                """{"roles":["WIZARD"]}""" to "unknown_role",
                """{"variant":"b"}""" to "variant_not_allowed",
                """{"allowList":[" "]}""" to "allow_list_entry_invalid",
            )
        cases.forEach { (body, code) ->
            put("documents.qr_handoff", body).andExpect {
                status { isBadRequest() }
                jsonPath("$.code") { value(code) }
            }
        }
        capture.events.size shouldBe 0
    }

    @Test
    fun `the admin list shows what an anonymous caller gets and who changed the flag`() {
        put("documents.qr_handoff", """{"everyone":true}""").andExpect { status { isNoContent() } }
        put("questionnaire.guide", """{"everyone":false}""").andExpect { status { isNoContent() } }
        mvc.get("/v1/admin/flags") { header("Authorization", "Bearer $admin") }.andExpect {
            status { isOk() }
            jsonPath("$.environment") { value("dev") }
            jsonPath("$.flags", hasSize<Any>(registry.definitions.size))
            jsonPath("$.flags[?(@.flag.key=='documents.qr_handoff')].effective") { value(true) }
            jsonPath("$.flags[?(@.flag.key=='documents.qr_handoff')].updatedBy") { value("admin-1") }
            jsonPath("$.flags[?(@.flag.key=='questionnaire.guide')].effective") { value(false) }
            jsonPath("$.flags[?(@.flag.key=='accountant.network')].effective") { value(false) }
        }
    }

    private fun dryRun(query: String) =
        mvc.get("/v1/admin/flags/documents.qr_handoff/evaluate$query") { header("Authorization", "Bearer $admin") }

    @Test
    fun `the dry run uses the shared evaluator`() {
        put("documents.qr_handoff", """{"allowList":["user-1"],"roles":["SUPPORT"]}""").andExpect { status { isNoContent() } }
        dryRun("?subject=user-1").andExpect { jsonPath("$.value") { value(true) } }
        dryRun("?subject=user-2").andExpect { jsonPath("$.value") { value(false) } }
        dryRun("?subject=user-2&roles=SUPPORT").andExpect { jsonPath("$.value") { value(true) } }
        dryRun("").andExpect { jsonPath("$.value") { value(false) } }
    }
}
