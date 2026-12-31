package bg.taxfiller.identity

import bg.taxfiller.security.Role
import com.fasterxml.jackson.databind.JsonNode
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.MediaType
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.httpBasic
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt
import org.springframework.test.web.servlet.ResultActionsDsl
import org.springframework.test.web.servlet.delete
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post
import org.springframework.test.web.servlet.request.RequestPostProcessor
import java.time.LocalDate
import java.time.ZoneId
import java.util.Base64
import java.util.UUID

/** AC02: account tiers, the upgrade through verification, the downgrade rules and the `tier` claim. */
class AccountTierTest : IdentityTestBase() {
    @Autowired lateinit var invitesSent: CapturingInvitationNotifier

    private fun self(id: UUID): RequestPostProcessor =
        jwt().jwt {
            it
                .subject(id.toString())
                .claim("roles", listOf("TAX_USER"))
                .claim("amr", listOf("pwd"))
                .claim("azp", "taxfiller-bff")
        }

    private fun admin(id: UUID): RequestPostProcessor =
        jwt().jwt {
            it
                .subject(id.toString())
                .claim("roles", listOf("ADMIN", "TAX_USER"))
                .claim("amr", listOf("pwd", "otp", "mfa"))
                .claim("azp", "taxfiller-admin")
        }

    private fun tier(id: UUID): ResultActionsDsl = mvc.get("/v1/users/me/tier") { with(self(id)) }

    private fun upgrade(id: UUID): ResultActionsDsl =
        mvc.post("/v1/users/me/tier/upgrade") {
            with(self(id))
            contentType = MediaType.APPLICATION_JSON
            content = json.writeValueAsString(mapOf("displayName" to "Sample Accountant", "acceptances" to accepting("accountant-terms")))
        }

    private fun downgrade(id: UUID): ResultActionsDsl = mvc.post("/v1/users/me/tier/downgrade") { with(self(id)) }

    private fun decide(
        adminId: UUID,
        target: UUID,
        action: String,
        reason: String? = null,
    ): ResultActionsDsl =
        mvc.post("/v1/admin/accountants/$target/$action") {
            with(admin(adminId))
            with(csrf())
            contentType = MediaType.APPLICATION_JSON
            content = json.writeValueAsString(reason?.let { mapOf("reason" to it) } ?: emptyMap<String, String>())
        }

    private fun storedTier(id: UUID): String =
        jdbc
            .sql("select tier from app_user where id = ?")
            .param(id)
            .query(String::class.java)
            .single()

    private fun claimsOf(tokens: JsonNode): JsonNode =
        json.readTree(Base64.getUrlDecoder().decode(tokens["access_token"].asText().split('.')[1]))

    @Test
    fun `a new account is personal everywhere, and the upgrade request alone changes nothing`() {
        val (id, email) = createUser()
        tier(id).andExpect {
            status { isOk() }
            jsonPath("$.tier") { value("personal") }
            jsonPath("$.request") { value(null as Any?) }
            jsonPath("$.canDowngrade") { value(false) }
            jsonPath("$.downgradeBlockedBy") { value(null as Any?) }
        }
        mvc.get("/v1/users/me") { with(self(id)) }.andExpect { jsonPath("$.tier") { value("personal") } }
        claimsOf(bffTokens(email))["tier"].asText() shouldBe "personal"
        upgrade(id).andExpect {
            status { isOk() }
            jsonPath("$.tier") { value("personal") }
            jsonPath("$.request.status") { value("pending") }
        }
        downgrade(id).andExpect {
            status { isConflict() }
            jsonPath("$.code") { value("already_personal") }
        }
    }

    @Test
    fun `approval makes the account an accountant, in the store, in me and in a new token`() {
        val (adminId, _) = createUser(Role.ADMIN)
        val (id, email) = createUser()
        upgrade(id)
        decide(adminId, id, "approve").andExpect { status { isOk() } }
        storedTier(id) shouldBe "accountant"
        tier(id).andExpect {
            jsonPath("$.tier") { value("accountant") }
            jsonPath("$.request.status") { value("verified") }
            jsonPath("$.canDowngrade") { value(true) }
        }
        mvc.get("/v1/users/me") { with(self(id)) }.andExpect { jsonPath("$.tier") { value("accountant") } }
        claimsOf(bffTokens(email))["tier"].asText() shouldBe "accountant"
    }

    @Test
    fun `an admin downgrade is the audited suspension with a reason, and the tier follows`() {
        val (adminId, _) = createUser(Role.ADMIN)
        val (id, _) = createUser(Role.ACCOUNTANT)
        storedTier(id) shouldBe "accountant"
        decide(adminId, id, "suspend").andExpect { status { isBadRequest() } }
        decide(adminId, id, "suspend", "requested_by_user").andExpect { status { isOk() } }
        storedTier(id) shouldBe "personal"
        // a staff suspension stays locked for the person: only staff reinstate it
        upgrade(id).andExpect { jsonPath("$.code") { value("accountant_profile_locked") } }
    }

    @Test
    fun `a downgrade waits until no client grant is running, then a new request starts the upgrade again`() {
        val (_, clientEmail) = createUser()
        val (id, email) = createUser(Role.ACCOUNTANT)
        invite(bffTokens(clientEmail), email)
        val accountant = bffTokens(email)
        val grant = body(accept(accountant, invitesSent.codeFor(email)))["id"].asText()
        tier(id).andExpect {
            jsonPath("$.canDowngrade") { value(false) }
            jsonPath("$.downgradeBlockedBy") { value("downgrade_blocked_active_grants") }
        }
        downgrade(id).andExpect {
            status { isConflict() }
            jsonPath("$.code") { value("downgrade_blocked_active_grants") }
        }
        // the accountant ends the grant themselves (or the client does); then the way back is open
        mvc.delete("/v1/delegations/$grant") { header("Authorization", bearer(accountant)) }.andExpect { status { isNoContent() } }
        downgrade(id).andExpect {
            status { isOk() }
            jsonPath("$.tier") { value("personal") }
            jsonPath("$.request.status") { value("suspended") }
            jsonPath("$.request.decisionReason") { value("downgraded_by_user") }
        }
        storedTier(id) shouldBe "personal"
        roles(id) shouldBe listOf("TAX_USER")
        claimsOf(bffTokens(email))["tier"].asText() shouldBe "personal"
        upgrade(id).andExpect { jsonPath("$.request.status") { value("pending") } }
    }

    @Test
    fun `an active partner of a firm cannot go back to personal`() {
        val (id, _) = createUser(Role.ACCOUNTANT)
        val firm = UUID.randomUUID()
        val now = java.sql.Timestamp.from(FIXED_INSTANT)
        jdbc
            .sql("insert into firm (id, name, created_by, created_at, updated_at) values (?, 'Sample firm', ?, ?, ?)")
            .params(firm, id, now, now)
            .update()
        jdbc
            .sql("insert into membership (id, firm_id, user_id, roles, status, joined_at) values (?, ?, ?, '{partner}', 'active', ?)")
            .params(UUID.randomUUID(), firm, id, now)
            .update()
        downgrade(id).andExpect {
            status { isConflict() }
            jsonPath("$.code") { value("downgrade_blocked_firm_partner") }
        }
        storedTier(id) shouldBe "accountant"
    }

    @Test
    fun `an exchanged token carries the acting accountant's tier in act and no tier of its own`() {
        val (_, clientEmail) = createUser()
        val (_, email) = createUser(Role.ACCOUNTANT)
        invite(bffTokens(clientEmail), email)
        val accountant = bffTokens(email)
        val grant = body(accept(accountant, invitesSent.codeFor(email)))["id"].asText()
        val exchanged = body(exchange(accountant, grant).andExpect { status { isOk() } })
        val claims = claimsOf(exchanged)
        claims["act"]["tier"].asText() shouldBe "accountant"
        claims.has("tier") shouldBe false
    }

    @Test
    fun `an account whose tier is not accountant cannot accept an invitation for itself`() {
        val (_, clientEmail) = createUser()
        val (id, email) = createUser(Role.ACCOUNTANT)
        jdbc.sql("update app_user set tier = 'personal' where id = ?").param(id).update()
        invite(bffTokens(clientEmail), email)
        accept(bffTokens(email), invitesSent.codeFor(email)).andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value("tier_required") }
        }
    }

    private fun roles(id: UUID): List<String> =
        jdbc
            .sql("select role from role_assignment where user_id = ? order by role")
            .param(id)
            .query(String::class.java)
            .list()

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
