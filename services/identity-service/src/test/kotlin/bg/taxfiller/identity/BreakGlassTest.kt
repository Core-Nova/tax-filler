package bg.taxfiller.identity

import bg.taxfiller.security.Role
import bg.taxfiller.security.TokenClaims
import bg.taxfiller.security.authz.CataloguePolicyDecider
import bg.taxfiller.security.authz.Decision
import bg.taxfiller.security.authz.DecisionContext
import bg.taxfiller.security.authz.DenyReason
import bg.taxfiller.security.authz.Permission
import bg.taxfiller.security.authz.Resource
import bg.taxfiller.security.authz.Subjects
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.longs.shouldBeBetween
import io.kotest.matchers.shouldBe
import io.kotest.matchers.types.shouldBeInstanceOf
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.MediaType
import org.springframework.security.oauth2.jwt.JwtDecoder
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt
import org.springframework.test.web.servlet.ResultActionsDsl
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.util.UUID

/** PV13: request, second-admin approval, one 30-minute read-only token bound to one user, and the user's notice. */
class BreakGlassTest : IdentityTestBase() {
    @Autowired lateinit var decoder: JwtDecoder

    @Autowired lateinit var breakGlassNotices: CapturingBreakGlassNotifier

    // test-quality: allow-clock the shared test clock is reset to the real instant so it agrees with the database's now()
    private val start: Instant = Instant.now()

    @AfterEach
    fun resetClock() = clock.set(start)

    private fun staff(
        id: UUID,
        vararg roles: Role,
        amr: List<String> = listOf("pwd", "otp", "mfa"),
    ) = jwt().jwt {
        it
            .subject(id.toString())
            .claim("roles", roles.map { r -> r.name } + "TAX_USER")
            .claim("amr", amr)
            .claim("azp", "taxfiller-admin")
    }

    private fun ask(
        support: UUID,
        target: UUID,
        reason: String = "user_request",
        vararg roles: Role = arrayOf(Role.SUPPORT),
    ): ResultActionsDsl =
        mvc.post("/v1/admin/break-glass") {
            with(staff(support, *roles))
            with(csrf())
            contentType = MediaType.APPLICATION_JSON
            content = json.writeValueAsString(mapOf("ticket" to "T-1042", "reason" to reason, "userId" to target.toString()))
        }

    private fun requestId(
        support: UUID,
        target: UUID,
    ): String {
        val body =
            ask(support, target)
                .andExpect { status { isCreated() } }
                .andReturn()
                .response.contentAsString
        return json.readTree(body)["id"].asText()
    }

    private fun post(
        path: String,
        caller: UUID,
        vararg roles: Role,
    ): ResultActionsDsl =
        mvc.post(path) {
            with(staff(caller, *roles))
            with(csrf())
        }

    @Test
    fun `support asks, a second admin approves, the token reads only that user's records and the user is told`() {
        val (target, email) = createUser()
        val (support, _) = createUser(Role.SUPPORT)
        val (admin, _) = createUser(Role.ADMIN)
        val id = requestId(support, target)
        mvc.get("/v1/admin/break-glass") { with(staff(admin, Role.ADMIN)) }.andExpect {
            status { isOk() }
            jsonPath("$.items[?(@.id == '$id')].status") { value("pending") }
        }
        post("/v1/admin/break-glass/$id/approve", admin, Role.ADMIN).andExpect {
            status { isOk() }
            jsonPath("$.status") { value("approved") }
            jsonPath("$.decidedBy") { value(admin.toString()) }
        }
        val body = post("/v1/admin/break-glass/$id/token", support, Role.SUPPORT).andExpect { status { isOk() } }
        val token = json.readTree(body.andReturn().response.contentAsString)["accessToken"].asText()

        val decoded = decoder.decode(token)
        decoded.subject shouldBe support.toString()
        decoded.getClaimAsStringList("roles") shouldContainExactly listOf("SUPPORT")
        decoded.getClaimAsStringList("scope") shouldContainExactly emptyList()
        Duration.between(decoded.issuedAt, decoded.expiresAt).toMinutes().shouldBeBetween(29, 30)
        val subject = Subjects.of(TokenClaims.principal(decoded.claims))
        val decider = CataloguePolicyDecider()
        // test-quality: allow-clock the decision reads the break-glass token, which is valid against the real time
        val context = DecisionContext(Clock.systemUTC())
        val own = Resource("case", "c-1", owner = target.toString(), taxYear = 2025)
        val other = Resource("case", "c-2", owner = UUID.randomUUID().toString(), taxYear = 2025)
        decider.decide(subject, Permission.CASE_READ, own, context).shouldBeInstanceOf<Decision.Allow>()
        decider.decide(subject, Permission.DOCUMENT_READ, own, context).shouldBeInstanceOf<Decision.Allow>()
        decider.decide(subject, Permission.CASE_READ, other, context) shouldBe Decision.Deny(DenyReason.BREAK_GLASS_REQUIRED)
        decider.decide(subject, Permission.CASE_WRITE, own, context) shouldBe Decision.Deny(DenyReason.PERMISSION_MISSING)

        breakGlassNotices.sent.filter { it.userId == target }.map { it.email } shouldContainExactly listOf(email)
        // once only
        post("/v1/admin/break-glass/$id/token", support, Role.SUPPORT).andExpect {
            status { isConflict() }
            jsonPath("$.code") { value("break_glass_not_approved") }
        }
    }

    @Test
    fun `the approver is never the requester, and support cannot approve`() {
        val (target, _) = createUser()
        val (both, _) = createUser(Role.SUPPORT, Role.ADMIN)
        val (support, _) = createUser(Role.SUPPORT)
        val id = requestId(both, target)
        post("/v1/admin/break-glass/$id/approve", both, Role.SUPPORT, Role.ADMIN).andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value("second_admin_required") }
        }
        post("/v1/admin/break-glass/$id/approve", support, Role.SUPPORT).andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value("staff_role_required") }
        }
        mvc.get("/v1/admin/break-glass") { with(staff(support, Role.SUPPORT)) }.andExpect { status { isForbidden() } }
    }

    @Test
    fun `only the requester opens, only after approval, and a rejected request never opens`() {
        val (target, _) = createUser()
        val (support, _) = createUser(Role.SUPPORT)
        val (colleague, _) = createUser(Role.SUPPORT)
        val (admin, _) = createUser(Role.ADMIN)
        val id = requestId(support, target)
        post("/v1/admin/break-glass/$id/token", support, Role.SUPPORT).andExpect {
            status { isConflict() }
            jsonPath("$.code") { value("break_glass_not_approved") }
        }
        post("/v1/admin/break-glass/$id/approve", admin, Role.ADMIN).andExpect { status { isOk() } }
        post("/v1/admin/break-glass/$id/token", colleague, Role.SUPPORT).andExpect {
            status { isNotFound() }
            jsonPath("$.code") { value("break_glass_not_found") }
        }

        val rejected = requestId(support, target)
        post("/v1/admin/break-glass/$rejected/reject", admin, Role.ADMIN).andExpect { jsonPath("$.status") { value("rejected") } }
        post("/v1/admin/break-glass/$rejected/approve", admin, Role.ADMIN).andExpect {
            status { isConflict() }
            jsonPath("$.code") { value("break_glass_not_pending") }
        }
        post("/v1/admin/break-glass/$rejected/token", support, Role.SUPPORT).andExpect { status { isConflict() } }
    }

    @Test
    fun `a request lapses after 24 hours and an approval after 4`() {
        val (target, _) = createUser()
        val (support, _) = createUser(Role.SUPPORT)
        val (admin, _) = createUser(Role.ADMIN)
        val late = requestId(support, target)
        val unused = requestId(support, target)
        post("/v1/admin/break-glass/$unused/approve", admin, Role.ADMIN).andExpect { status { isOk() } }
        clock.advance(Duration.ofHours(25))
        post("/v1/admin/break-glass/$late/approve", admin, Role.ADMIN).andExpect {
            status { isConflict() }
            jsonPath("$.code") { value("break_glass_lapsed") }
        }
        mvc.get("/v1/admin/break-glass") { with(staff(admin, Role.ADMIN)) }.andExpect {
            jsonPath("$.items[?(@.id == '$late')]") { isEmpty() }
        }
        post("/v1/admin/break-glass/$unused/token", support, Role.SUPPORT).andExpect {
            status { isConflict() }
            jsonPath("$.code") { value("break_glass_lapsed") }
        }
    }

    @Test
    fun `never on oneself, a staff account, an unknown reason or without a second factor`() {
        val (target, _) = createUser()
        val (support, _) = createUser(Role.SUPPORT)
        val (admin, _) = createUser(Role.ADMIN)
        ask(support, support).andExpect { jsonPath("$.code") { value("self_target_not_allowed") } }
        ask(support, admin).andExpect { jsonPath("$.code") { value("staff_target_not_allowed") } }
        ask(support, target, reason = "curiosity").andExpect { jsonPath("$.code") { value("unknown_reason") } }
        ask(support, UUID.randomUUID()).andExpect { status { isNotFound() } }
        ask(admin, target, roles = arrayOf(Role.ADMIN)).andExpect { jsonPath("$.code") { value("staff_role_required") } }
        mvc
            .post("/v1/admin/break-glass") {
                with(staff(support, Role.SUPPORT, amr = listOf("pwd")))
                with(csrf())
                contentType = MediaType.APPLICATION_JSON
                content = json.writeValueAsString(mapOf("ticket" to "T-1", "reason" to "incident", "userId" to target.toString()))
            }.andExpect {
                status { isForbidden() }
                jsonPath("$.code") { value("second_factor_required") }
            }
    }

    @Test
    fun `the requester lists their own requests and ends an opened session early, once, before it expires`() {
        val (target, _) = createUser()
        val (support, _) = createUser(Role.SUPPORT)
        val (colleague, _) = createUser(Role.SUPPORT)
        val (admin, _) = createUser(Role.ADMIN)
        val id = requestId(support, target)
        val theirs = requestId(colleague, target)
        mvc.get("/v1/admin/break-glass/mine") { with(staff(support, Role.SUPPORT)) }.andExpect {
            status { isOk() }
            jsonPath("$.items[?(@.id == '$id')].status") { value("pending") }
            jsonPath("$.items[?(@.id == '$theirs')]") { isEmpty() }
        }
        mvc.get("/v1/admin/break-glass/mine") { with(staff(admin, Role.ADMIN)) }.andExpect { status { isForbidden() } }
        post("/v1/admin/break-glass/$id/end", support, Role.SUPPORT).andExpect {
            status { isConflict() }
            jsonPath("$.code") { value("break_glass_not_open") }
        }
        post("/v1/admin/break-glass/$id/approve", admin, Role.ADMIN).andExpect { status { isOk() } }
        post("/v1/admin/break-glass/$id/token", support, Role.SUPPORT).andExpect { status { isOk() } }
        post("/v1/admin/break-glass/$id/end", colleague, Role.SUPPORT).andExpect {
            status { isNotFound() }
            jsonPath("$.code") { value("break_glass_not_found") }
        }
        post("/v1/admin/break-glass/$id/end", support, Role.SUPPORT).andExpect {
            status { isOk() }
            jsonPath("$.status") { value("ended") }
            jsonPath("$.endedAt") { exists() }
        }
        post("/v1/admin/break-glass/$id/end", support, Role.SUPPORT).andExpect { status { isConflict() } }
        post("/v1/admin/break-glass/$id/token", support, Role.SUPPORT).andExpect { status { isConflict() } }
    }

    @Test
    fun `an expired session can no longer be ended`() {
        val (target, _) = createUser()
        val (support, _) = createUser(Role.SUPPORT)
        val (admin, _) = createUser(Role.ADMIN)
        val id = requestId(support, target)
        post("/v1/admin/break-glass/$id/approve", admin, Role.ADMIN).andExpect { status { isOk() } }
        post("/v1/admin/break-glass/$id/token", support, Role.SUPPORT).andExpect { status { isOk() } }
        clock.advance(Duration.ofMinutes(31))
        post("/v1/admin/break-glass/$id/end", support, Role.SUPPORT).andExpect {
            status { isConflict() }
            jsonPath("$.code") { value("break_glass_not_open") }
        }
    }
}
