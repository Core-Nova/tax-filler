package bg.taxfiller.identity

import bg.taxfiller.security.Role
import ch.qos.logback.classic.Logger
import ch.qos.logback.classic.spi.ILoggingEvent
import ch.qos.logback.core.read.ListAppender
import com.fasterxml.jackson.databind.JsonNode
import io.kotest.matchers.collections.shouldContain
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.MediaType
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.httpBasic
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt
import org.springframework.test.web.servlet.ResultActionsDsl
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post
import org.springframework.test.web.servlet.put
import org.springframework.test.web.servlet.request.RequestPostProcessor
import java.time.LocalDate
import java.time.ZoneId
import java.util.UUID

/** N01: the accountant profile, its verification by staff, and what an unverified accountant can no longer do. */
class AccountantProfileTest : IdentityTestBase() {
    @Autowired lateinit var invitesSent: CapturingInvitationNotifier

    private val auditLog = LoggerFactory.getLogger("audit.admin") as Logger
    private val lines = ListAppender<ILoggingEvent>()

    @BeforeEach
    fun captureAudit() {
        lines.start()
        auditLog.addAppender(lines)
    }

    @AfterEach
    fun releaseAudit() {
        auditLog.detachAppender(lines)
    }

    private fun self(id: UUID): RequestPostProcessor =
        jwt().jwt {
            it
                .subject(id.toString())
                .claim("roles", listOf("TAX_USER"))
                .claim("amr", listOf("pwd"))
                .claim("azp", "taxfiller-bff")
        }

    private fun staff(
        id: UUID,
        role: Role,
    ): RequestPostProcessor =
        jwt().jwt {
            it
                .subject(id.toString())
                .claim("roles", listOf(role.name, "TAX_USER"))
                .claim("amr", listOf("pwd", "otp", "mfa"))
                .claim("azp", "taxfiller-admin")
        }

    private fun submit(
        id: UUID,
        body: Map<String, Any?> = mapOf("displayName" to "Sample Accountant", "registrationNumber" to "REG-0001"),
    ): ResultActionsDsl =
        mvc.post("/v1/users/me/accountant-profile") {
            with(self(id))
            contentType = MediaType.APPLICATION_JSON
            content = json.writeValueAsString(mapOf("acceptances" to accepting("accountant-terms")) + body)
        }

    private fun decide(
        admin: UUID,
        target: UUID,
        action: String,
        reason: String? = null,
        role: Role = Role.ADMIN,
    ): ResultActionsDsl =
        mvc.post("/v1/admin/accountants/$target/$action") {
            with(staff(admin, role))
            with(csrf())
            contentType = MediaType.APPLICATION_JSON
            content = json.writeValueAsString(reason?.let { mapOf("reason" to it) } ?: emptyMap<String, String>())
        }

    private fun roles(id: UUID): List<String> =
        jdbc
            .sql("select role from role_assignment where user_id = ? order by role")
            .param(id)
            .query(String::class.java)
            .list()

    private fun status(id: UUID): String? =
        jdbc
            .sql("select status from accountant_profile where user_id = ?")
            .param(id)
            .query(String::class.java)
            .optional()
            .orElse(null)

    @Test
    fun `a person submits a profile, sees it pending, edits it while pending and nobody else's`() {
        val (id, _) = createUser()
        mvc.get("/v1/users/me/accountant-profile") { with(self(id)) }.andExpect {
            status { isNotFound() }
            jsonPath("$.code") { value("accountant_profile_not_found") }
        }
        submit(id).andExpect {
            status { isOk() }
            jsonPath("$.status") { value("pending") }
            jsonPath("$.displayName") { value("Sample Accountant") }
            jsonPath("$.registrationNumber") { value("REG-0001") }
        }
        submit(id, mapOf("displayName" to "  Renamed  ", "registrationNumber" to "")).andExpect {
            jsonPath("$.displayName") { value("Renamed") }
            jsonPath("$.registrationNumber") { doesNotExist() }
        }
        submit(id, mapOf("displayName" to "")).andExpect { status { isBadRequest() } }
        submit(id, mapOf("displayName" to "x", "registrationNumber" to "9".repeat(41))).andExpect { status { isBadRequest() } }
        roles(id) shouldBe listOf("TAX_USER")
    }

    @Test
    fun `an admin approves a pending profile and the ACCOUNTANT role comes with it, audited without names`() {
        val (admin, _) = createUser(Role.ADMIN)
        val (id, _) = createUser()
        submit(id)
        mvc.get("/v1/admin/accountants?status=pending") { with(staff(admin, Role.ADMIN)) }.andExpect {
            status { isOk() }
            jsonPath("$.items[?(@.userId == '$id')].displayName") { value("Sample Accountant") }
        }
        decide(admin, id, "approve").andExpect {
            status { isOk() }
            jsonPath("$.status") { value("verified") }
            jsonPath("$.decidedBy") { value(admin.toString()) }
            jsonPath("$.decisionReason") { value("documents_ok") }
        }
        roles(id) shouldContain "ACCOUNTANT"
        // a verified profile is no longer the person's to change
        submit(id).andExpect {
            status { isConflict() }
            jsonPath("$.code") { value("accountant_profile_locked") }
        }
        decide(admin, id, "approve").andExpect { jsonPath("$.code") { value("transition_not_allowed") } }
        val audit = lines.list.map { it.formattedMessage }
        audit shouldContain "admin_action actor=$admin action=accountant.approve target=$id outcome=ok"
        audit.forEach {
            it shouldNotContain "Sample"
            it shouldNotContain "REG-0001"
        }
    }

    @Test
    fun `support sees the queue but only an admin decides, and never on their own profile`() {
        val (admin, _) = createUser(Role.ADMIN)
        val (support, _) = createUser(Role.SUPPORT)
        val (id, _) = createUser()
        submit(id)
        submit(admin)
        mvc.get("/v1/admin/accountants") { with(staff(support, Role.SUPPORT)) }.andExpect { status { isOk() } }
        decide(support, id, "approve", role = Role.SUPPORT).andExpect { status { isForbidden() } }
        mvc.get("/v1/admin/accountants") { with(self(id)) }.andExpect { status { isForbidden() } }
        decide(admin, admin, "approve").andExpect { jsonPath("$.code") { value("cannot_decide_own_profile") } }
        decide(admin, UUID.randomUUID(), "approve").andExpect { status { isNotFound() } }
        mvc.get("/v1/admin/accountants?status=wizard") { with(staff(admin, Role.ADMIN)) }.andExpect { status { isBadRequest() } }
        status(id) shouldBe "pending"
    }

    @Test
    fun `a rejection needs a listed reason, and resubmitting puts the profile back in the queue`() {
        val (admin, _) = createUser(Role.ADMIN)
        val (id, _) = createUser()
        submit(id)
        decide(admin, id, "reject").andExpect { status { isBadRequest() } }
        decide(admin, id, "reject", "free text about the person").andExpect { jsonPath("$.code") { value("unknown_reason") } }
        decide(admin, id, "reject", "migrated").andExpect { jsonPath("$.code") { value("unknown_reason") } }
        decide(admin, id, "reject", "registration_not_found").andExpect {
            status { isOk() }
            jsonPath("$.status") { value("rejected") }
            jsonPath("$.decisionReason") { value("registration_not_found") }
        }
        roles(id) shouldBe listOf("TAX_USER")
        mvc.get("/v1/users/me/accountant-profile") { with(self(id)) }.andExpect { jsonPath("$.status") { value("rejected") } }
        submit(id).andExpect {
            jsonPath("$.status") { value("pending") }
            jsonPath("$.decidedAt") { doesNotExist() }
        }
        decide(admin, id, "suspend", "misconduct").andExpect { jsonPath("$.code") { value("transition_not_allowed") } }
    }

    @Test
    fun `an unverified account cannot accept an invitation`() {
        val (_, clientEmail) = createUser()
        val (pendingId, pendingEmail) = createUser()
        submit(pendingId)
        invite(bffTokens(clientEmail), pendingEmail)
        accept(bffTokens(pendingEmail), invitesSent.codeFor(pendingEmail)).andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value("accountant_not_verified") }
        }
    }

    @Test
    fun `a suspended accountant can no longer exchange a token under the grants they hold`() {
        val (admin, _) = createUser(Role.ADMIN)
        val (_, clientEmail) = createUser()
        val (accountantId, accountantEmail) = createUser(Role.ACCOUNTANT)
        invite(bffTokens(clientEmail), accountantEmail)
        val accountant = bffTokens(accountantEmail)
        val grant = body(accept(accountant, invitesSent.codeFor(accountantEmail)))["id"].asText()
        exchange(accountant, grant).andExpect { status { isOk() } }

        decide(admin, accountantId, "suspend", "misconduct").andExpect { jsonPath("$.status") { value("suspended") } }
        roles(accountantId) shouldBe listOf("TAX_USER")
        // the sessions ended with the role, so the old token is refused; a new sign-in is refused for the profile
        exchange(accountant, grant).andExpect { jsonPath("$.error") { value("invalid_grant") } }
        exchange(bffTokens(accountantEmail), grant).andExpect {
            status { isBadRequest() }
            jsonPath("$.error_description") { value("accountant_not_verified") }
        }
        // the grant itself stays (the client's to end); an approval reinstates the accountant
        decide(admin, accountantId, "approve").andExpect { jsonPath("$.status") { value("verified") } }
        exchange(bffTokens(accountantEmail), grant).andExpect { status { isOk() } }
    }

    @Test
    fun `the ACCOUNTANT role is not given by a role change without a verified profile, and taking it away suspends`() {
        val (admin, _) = createUser(Role.ADMIN)
        val (plain, _) = createUser()
        putRoles(admin, plain, """{"roles":["ACCOUNTANT"]}""").andExpect {
            status { isConflict() }
            jsonPath("$.code") { value("accountant_not_verified") }
        }
        roles(plain) shouldBe listOf("TAX_USER")
        val (accountant, _) = createUser(Role.ACCOUNTANT)
        putRoles(admin, accountant, """{"roles":["ACCOUNTANT","ANALYST"]}""").andExpect { status { isOk() } }
        putRoles(admin, accountant, """{"roles":[]}""").andExpect { status { isOk() } }
        status(accountant) shouldBe "suspended"
        jdbc
            .sql("select decision_reason from accountant_profile where user_id = ?")
            .param(accountant)
            .query(String::class.java)
            .single() shouldBe "role_removed"
    }

    private fun putRoles(
        admin: UUID,
        target: UUID,
        body: String,
    ) = mvc.put("/v1/admin/users/$target/roles") {
        with(staff(admin, Role.ADMIN))
        with(csrf())
        contentType = MediaType.APPLICATION_JSON
        content = body
    }

    private fun bearer(tokens: JsonNode) = "Bearer ${tokens["access_token"].asText()}"

    private fun invite(
        client: JsonNode,
        email: String,
    ) {
        val lastDay = LocalDate.now(clock.withZone(ZoneId.of("Europe/Sofia"))).plusMonths(3).toString()
        mvc
            .post("/v1/delegations/invitations") {
                header("Authorization", bearer(client))
                contentType = MediaType.APPLICATION_JSON
                content =
                    json.writeValueAsString(
                        mapOf("email" to email, "lastDay" to lastDay, "scopes" to listOf("case:read"), "taxYears" to listOf(2025)),
                    )
            }.andExpect { status { isCreated() } }
    }

    private fun accept(
        accountant: JsonNode,
        code: String,
    ): ResultActionsDsl =
        mvc.post("/v1/delegations/invitations/accept") {
            header("Authorization", bearer(accountant))
            contentType = MediaType.APPLICATION_JSON
            content = json.writeValueAsString(mapOf("code" to code))
        }

    private fun exchange(
        accountant: JsonNode,
        grantId: String,
    ): ResultActionsDsl =
        mvc.post("/oauth2/token") {
            with(httpBasic(props.clients.bff.id, props.clients.bff.secret!!))
            param("grant_type", "urn:ietf:params:oauth:grant-type:token-exchange")
            param("subject_token", accountant["access_token"].asText())
            param("subject_token_type", "urn:ietf:params:oauth:token-type:access_token")
            param("delegation_id", grantId)
        }

    private fun body(result: ResultActionsDsl): JsonNode = json.readTree(result.andReturn().response.contentAsString)
}
