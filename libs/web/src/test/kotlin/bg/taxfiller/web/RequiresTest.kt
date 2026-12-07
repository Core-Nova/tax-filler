package bg.taxfiller.web

import bg.taxfiller.security.Role
import bg.taxfiller.security.TestTokens
import bg.taxfiller.security.TokenVerifier
import bg.taxfiller.security.authz.AuthorizedRecord
import bg.taxfiller.security.authz.CataloguePolicyDecider
import bg.taxfiller.security.authz.DecisionRecord
import bg.taxfiller.security.authz.DecisionRecorder
import bg.taxfiller.security.authz.DenyReason
import bg.taxfiller.security.authz.NoPermission
import bg.taxfiller.security.authz.OwnedResource
import bg.taxfiller.security.authz.PolicyDecider
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.Resource
import bg.taxfiller.security.authz.ResourceOwnerLoader
import bg.taxfiller.security.authz.ResourceTypes
import bg.taxfiller.web.authz.AccessDeniedListener
import bg.taxfiller.web.authz.FirmContext
import bg.taxfiller.web.authz.FirmFacts
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Import
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RestController
import java.util.concurrent.CopyOnWriteArrayList

/** A record of the test service: owner, year and whether it is locked. */
data class Box(
    val id: String,
    val owner: String,
    val year: Int,
    val locked: Boolean = false,
)

@RestController
class BoxController {
    @GetMapping("/boxes/{id}")
    @Requires("case.read", resource = "box")
    fun read(
        @AuthorizedRecord box: Box,
    ) = mapOf("id" to box.id, "owner" to box.owner)

    @PostMapping("/boxes/{id}")
    @Requires("document.upload", "case.write", resource = "box")
    fun write(
        @PathVariable id: String,
    ) = mapOf("written" to id)

    @GetMapping("/boxes/{id}/reveal")
    @Requires("case.personal.reveal", resource = "box")
    fun reveal(
        @PathVariable id: String,
    ) = mapOf("id" to id)

    @GetMapping("/staff/users")
    @Requires("admin.users.read")
    fun users() = mapOf("ok" to true)

    @GetMapping("/me/export/{year}")
    @Requires("account.export", resource = ResourceTypes.SELF, yearParam = "year")
    fun export(
        @PathVariable year: Int,
    ) = mapOf("year" to year)

    @GetMapping("/firm/members")
    @Requires("firm.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun members() = mapOf("ok" to true)

    @PostMapping("/firm/settings")
    @Requires("firm.manage", resource = ResourceTypes.ACTIVE_FIRM)
    fun settings() = mapOf("ok" to true)

    @GetMapping("/open/estimate")
    @NoPermission("computes on what the caller sends; nothing stored")
    fun estimate() = mapOf("ok" to true)
}

@TestConfiguration
class AuthzTestConfig {
    val denials = CopyOnWriteArrayList<String>()
    val records = CopyOnWriteArrayList<DecisionRecord>()

    @Volatile var recorderDown = false

    @Bean
    fun decisionRecorder(): DecisionRecorder =
        DecisionRecorder {
            check(!recorderDown) { "outbox down" }
            records.add(it)
        }

    @Bean
    fun policyDecider(): PolicyDecider = CataloguePolicyDecider()

    @Bean
    fun boxLoader(): ResourceOwnerLoader =
        object : ResourceOwnerLoader {
            private val boxes =
                listOf(Box("b-1", "owner-1", 2026), Box("b-locked", "owner-1", 2026, locked = true)).associateBy { it.id }

            override fun load(
                type: String,
                id: String,
            ): OwnedResource? = boxes[id]?.let { OwnedResource(Resource(type, it.id, it.owner, it.year, it.locked), it) }

            override fun notFoundCode(type: String): String = "box_not_found"
        }

    /** identity knows which members were deactivated after their token was issued. */
    @Bean
    fun firmFacts(): FirmFacts = FirmFacts { _, _ -> FirmContext(inactiveMembers = setOf("m-gone")) }

    @Bean
    fun denialListener(): AccessDeniedListener =
        AccessDeniedListener { request, _, permissions, reason ->
            denials.add("${request.requestURI} ${permissions.joinToString { it.key }} ${reason.code}")
        }

    @Bean
    fun testTokens() = TestTokens()

    @Bean
    fun tokenVerifier(tokens: TestTokens): TokenVerifier = tokens.verifier()
}

@SpringBootTest(classes = [TestApp::class], properties = ["taxfiller.security.public-paths=/open/**", "taxfiller.web.api-prefix="])
@AutoConfigureMockMvc
@Import(AuthzTestConfig::class)
class RequiresTest {
    @Autowired lateinit var mvc: MockMvc

    @Autowired lateinit var tokens: TestTokens

    @Autowired lateinit var config: AuthzTestConfig

    @BeforeEach
    fun clear() {
        config.denials.clear()
        config.records.clear()
        config.recorderDown = false
    }

    private fun owner() = "Bearer ${tokens.user("owner-1")}"

    private fun delegate(
        scopes: Set<String>,
        years: Set<Int> = setOf(2026),
    ) = "Bearer ${tokens.delegated("owner-1", "acc-1", scopes, years)}"

    @Test
    fun `the owner reads the record, which reaches the controller without a second read`() {
        mvc.get("/boxes/b-1") { header("Authorization", owner()) }.andExpect {
            status { isOk() }
            jsonPath("$.owner") { value("owner-1") }
        }
        config.denials.shouldBeEmpty()
    }

    @Test
    fun `a stranger and a missing record get the same 404 with the record's code`() {
        mvc.get("/boxes/b-1") { header("Authorization", "Bearer ${tokens.user("stranger")}") }.andExpect {
            status { isNotFound() }
            jsonPath("$.code") { value("box_not_found") }
            content { contentTypeCompatibleWith("application/problem+json") }
        }
        mvc.get("/boxes/nope") { header("Authorization", owner()) }.andExpect {
            status { isNotFound() }
            jsonPath("$.code") { value("box_not_found") }
        }
        config.denials shouldContainExactly listOf("/boxes/b-1 case.read not_found", "/boxes/nope case.read not_found")
    }

    @Test
    fun `a delegate is held to the grant's scopes and years, with the reason as code`() {
        mvc.get("/boxes/b-1") { header("Authorization", delegate(setOf("case:read"))) }.andExpect { status { isOk() } }
        mvc.get("/boxes/b-1") { header("Authorization", delegate(setOf("documents:read"))) }.andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value(DenyReason.PERMISSION_MISSING.code) }
        }
        mvc.get("/boxes/b-1") { header("Authorization", delegate(setOf("case:read"), setOf(2025))) }.andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value(DenyReason.GRANT_YEAR_MISMATCH.code) }
        }
        mvc.get("/boxes/b-1/reveal") { header("Authorization", delegate(setOf("case:read"))) }.andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value(DenyReason.OWNER_IN_PERSON_REQUIRED.code) }
        }
    }

    @Test
    fun `every listed permission is needed, and a locked record refuses writes`() {
        mvc.post("/boxes/b-1") { header("Authorization", delegate(setOf("documents:write"))) }.andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value(DenyReason.PERMISSION_MISSING.code) }
        }
        mvc.post("/boxes/b-1") { header("Authorization", delegate(setOf("documents:write", "case:write"))) }.andExpect {
            status { isOk() }
        }
        mvc.post("/boxes/b-locked") { header("Authorization", owner()) }.andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value(DenyReason.CASE_LOCKED.code) }
        }
    }

    @Test
    fun `firm-wide calls are decided on the caller's active firm by its roles (AX04)`() {
        val partner = "Bearer ${tokens.member("m-1", "f-1", listOf("partner"))}"
        val reception = "Bearer ${tokens.member("m-2", "f-1", listOf("reception"))}"
        mvc.get("/firm/members") { header("Authorization", reception) }.andExpect { status { isOk() } }
        mvc.post("/firm/settings") { header("Authorization", partner) }.andExpect { status { isOk() } }
        mvc.post("/firm/settings") { header("Authorization", reception) }.andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value(DenyReason.PARTNER_ONLY.code) }
        }
    }

    @Test
    fun `no active firm is 404, a deactivated member and a missing second factor are refused`() {
        mvc.get("/firm/members") { header("Authorization", owner()) }.andExpect { status { isNotFound() } }
        mvc
            .get("/firm/members") { header("Authorization", "Bearer ${tokens.member("m-gone", "f-1", listOf("partner"))}") }
            .andExpect { jsonPath("$.code") { value(DenyReason.MEMBER_INACTIVE.code) } }
        mvc
            .get("/firm/members") { header("Authorization", "Bearer ${tokens.member("m-1", "f-1", listOf("partner"), listOf("pwd"))}") }
            .andExpect { jsonPath("$.code") { value(DenyReason.SECOND_FACTOR_REQUIRED.code) } }
    }

    @Test
    fun `staff permissions need a staff role, a second factor and no actor`() {
        mvc.get("/staff/users") { header("Authorization", "Bearer ${tokens.user("s-1", setOf(Role.SUPPORT))}") }.andExpect {
            status { isOk() }
        }
        mvc
            .get("/staff/users") { header("Authorization", "Bearer ${tokens.withAmr("s-1", setOf(Role.SUPPORT), listOf("pwd"))}") }
            .andExpect { jsonPath("$.code") { value(DenyReason.SECOND_FACTOR_REQUIRED.code) } }
        mvc.get("/staff/users") { header("Authorization", owner()) }.andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value(DenyReason.STAFF_ROLE_REQUIRED.code) }
        }
        mvc.get("/staff/users") { header("Authorization", delegate(setOf("case:read"))) }.andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value(DenyReason.STAFF_ROLE_REQUIRED.code) }
        }
    }

    @Test
    fun `own data is the caller's in person, with the tax year from the path`() {
        mvc.get("/me/export/2026") { header("Authorization", owner()) }.andExpect { status { isOk() } }
        mvc.get("/me/export/2026") { header("Authorization", delegate(setOf("case:read"))) }.andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value(DenyReason.OWNER_IN_PERSON_REQUIRED.code) }
        }
    }

    @Test
    fun `no token is a 401 and an endpoint without @Requires is left alone`() {
        mvc.get("/boxes/b-1").andExpect { status { isUnauthorized() } }
        mvc.get("/open/estimate").andExpect { status { isOk() } }
    }

    @Test
    fun `every decision but an owner's own read leaves a decision record with the request id`() {
        mvc.get("/boxes/b-1") { header("Authorization", owner()) }.andExpect { status { isOk() } }
        config.records.shouldBeEmpty()
        mvc
            .get("/boxes/b-1") {
                header("Authorization", delegate(setOf("case:read")))
                header("X-Request-Id", "req-delegate-1")
            }.andExpect { status { isOk() } }
        mvc.post("/boxes/b-locked") { header("Authorization", owner()) }.andExpect { status { isForbidden() } }
        mvc.get("/boxes/nope") { header("Authorization", owner()) }.andExpect { status { isNotFound() } }
        config.records.map {
            "${it.permission} ${it.result} ${it.relationship} ${it.reason} ${it.actor} ${it.requestId != null}"
        } shouldContainExactly
            listOf(
                "case.read allow delegate null acc-1 true",
                "document.upload deny null case_locked null true",
                "case.write deny null case_locked null true",
                "case.read deny null not_found null true",
            )
        config.records[0].requestId shouldBe "req-delegate-1"
        config.records.map { it.service }.toSet() shouldBe setOf("unknown")
    }

    @Test
    fun `a record that cannot be written refuses staff and delegates with 503 and lets the owner through`() {
        config.recorderDown = true
        mvc.get("/boxes/b-1") { header("Authorization", delegate(setOf("case:read"))) }.andExpect {
            status { isServiceUnavailable() }
            jsonPath("$.code") { value("audit_unavailable") }
        }
        mvc.get("/staff/users") { header("Authorization", "Bearer ${tokens.user("s-1", setOf(Role.SUPPORT))}") }.andExpect {
            status { isServiceUnavailable() }
        }
        mvc.post("/boxes/b-1") { header("Authorization", owner()) }.andExpect { status { isOk() } }
        config.records.shouldBeEmpty()
    }
}
