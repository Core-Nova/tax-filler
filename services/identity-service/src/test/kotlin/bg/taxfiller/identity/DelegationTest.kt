package bg.taxfiller.identity

import bg.taxfiller.identity.service.DelegationGrantService
import bg.taxfiller.security.Role
import com.fasterxml.jackson.databind.JsonNode
import com.nimbusds.jwt.SignedJWT
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.MediaType
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.httpBasic
import org.springframework.test.web.servlet.ResultActionsDsl
import org.springframework.test.web.servlet.delete
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post
import java.time.LocalDate
import java.time.ZoneId
import java.util.UUID

/** PV10: invitations, grants, revocation, expiry and the token exchange, through the real endpoints and tokens. */
class DelegationTest : IdentityTestBase() {
    @Autowired lateinit var invitesSent: CapturingInvitationNotifier

    @Autowired lateinit var grantService: DelegationGrantService

    private val sofia = ZoneId.of("Europe/Sofia")

    private fun bearer(tokens: JsonNode) = "Bearer ${tokens["access_token"].asText()}"

    private fun lastDay(months: Long = 3): String = LocalDate.now(clock.withZone(sofia)).plusMonths(months).toString()

    private fun invite(
        client: JsonNode,
        email: String,
        body: Map<String, Any?> = mapOf("scopes" to listOf("case:read", "documents:read"), "taxYears" to listOf(2025)),
    ): ResultActionsDsl =
        mvc.post("/v1/delegations/invitations") {
            header("Authorization", bearer(client))
            contentType = MediaType.APPLICATION_JSON
            content = json.writeValueAsString(mapOf("email" to email, "lastDay" to lastDay()) + body)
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

    /** The BFF exchanging the accountant's token for one that acts under [grantId]. */
    private fun exchange(
        accountant: JsonNode,
        grantId: String,
        scope: String? = null,
    ): ResultActionsDsl =
        mvc.post("/oauth2/token") {
            with(httpBasic(props.clients.bff.id, props.clients.bff.secret!!))
            param("grant_type", "urn:ietf:params:oauth:grant-type:token-exchange")
            param("subject_token", accountant["access_token"].asText())
            param("subject_token_type", "urn:ietf:params:oauth:token-type:access_token")
            param("delegation_id", grantId)
            scope?.let { param("scope", it) }
        }

    private fun body(result: ResultActionsDsl): JsonNode = json.readTree(result.andReturn().response.contentAsString)

    /** Client and accountant signed in through the BFF client, and a grant from one to the other; returns (client, accountant, grant). */
    private fun granted(): Triple<JsonNode, JsonNode, JsonNode> {
        val (_, clientEmail) = createUser()
        val (_, accountantEmail) = createUser(Role.ACCOUNTANT)
        val client = bffTokens(clientEmail)
        val accountant = bffTokens(accountantEmail)
        invite(client, accountantEmail).andExpect { status { isCreated() } }
        val grant = body(accept(accountant, invitesSent.codeFor(accountantEmail)).andExpect { status { isCreated() } })
        return Triple(client, accountant, grant)
    }

    private fun outbox(
        subject: String,
        grantId: String,
    ): List<JsonNode> =
        jdbc
            .sql("select payload::text from outbox_event where subject = ? and payload->>'grantId' = ?")
            .params(subject, grantId)
            .query(String::class.java)
            .list()
            .map { json.readTree(it) }

    @Test
    fun `a client invites, the accountant accepts once, both see the grant and the event carries ids only`() {
        val (clientId, clientEmail) = createUser()
        val (accountantId, accountantEmail) = createUser(Role.ACCOUNTANT)
        val client = bffTokens(clientEmail)
        val accountant = bffTokens(accountantEmail)
        val invitation = body(invite(client, accountantEmail).andExpect { status { isCreated() } })
        invitation["status"].asText() shouldBe "open"
        val mail = invitesSent.sent.last { it.email == accountantEmail }
        mail.clientUserId shouldBe clientId
        val stored =
            jdbc
                .sql(
                    "select * from delegation_invitation where id = ?::uuid",
                ).param(invitation["id"].asText())
                .query()
                .listOfRows()
                .single()
        stored.values.joinToString() shouldNotContain accountantEmail
        stored.values.joinToString() shouldNotContain invitesSent.codeFor(accountantEmail)

        val grant = body(accept(accountant, invitesSent.codeFor(accountantEmail)).andExpect { status { isCreated() } })
        grant["clientUserId"].asText() shouldBe clientId.toString()
        grant["accountantUserId"].asText() shouldBe accountantId.toString()
        grant["scopes"].map { it.asText() } shouldContainExactly listOf("case:read", "documents:read")
        accept(accountant, invitesSent.codeFor(accountantEmail)).andExpect { status { isNotFound() } }

        val given = body(mvc.get("/v1/delegations") { header("Authorization", bearer(client)) }.andExpect { status { isOk() } })
        given["given"].single()["id"].asText() shouldBe grant["id"].asText()
        val held = body(mvc.get("/v1/delegations") { header("Authorization", bearer(accountant)) })
        held["held"].single()["id"].asText() shouldBe grant["id"].asText()
        val event = outbox("identity.grant.created.v1", grant["id"].asText()).single()
        event["taxYears"].map { it.asInt() } shouldBe listOf(2025)
        event["granteeKind"].asText() shouldBe "accountant"
        event.toString() shouldNotContain "@"
    }

    @Test
    fun `invitations are refused for bad terms, for oneself and for a delegate`() {
        val (_, clientEmail) = createUser()
        val client = bffTokens(clientEmail)
        val other = "accountant-${UUID.randomUUID().toString().take(6)}@example.test"
        invite(client, other, mapOf("scopes" to listOf("filing:submit"), "taxYears" to listOf(2025)))
            .andExpect { jsonPath("$.code") { value("scope_not_delegable") } }
        invite(
            client,
            other,
            mapOf("scopes" to listOf("case:read"), "taxYears" to emptyList<Int>()),
        ).andExpect { status { isBadRequest() } }
        invite(client, other, mapOf("scopes" to listOf("case:read"), "taxYears" to listOf(2025), "lastDay" to lastDay(16)))
            .andExpect { jsonPath("$.code") { value("grant_end_out_of_range") } }
        invite(client, clientEmail).andExpect { jsonPath("$.code") { value("cannot_invite_self") } }
        val (_, accountant, grant) = granted()
        val delegated = body(exchange(accountant, grant["id"].asText()).andExpect { status { isOk() } })
        invite(delegated, other).andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value("owner_in_person_required") }
        }
    }

    @Test
    fun `only an accountant whose address was invited can accept, and a cancelled invitation is gone`() {
        val (_, clientEmail) = createUser()
        val (_, accountantEmail) = createUser(Role.ACCOUNTANT)
        val (_, otherAccountantEmail) = createUser(Role.ACCOUNTANT)
        val (_, plainEmail) = createUser()
        val client = bffTokens(clientEmail)
        invite(client, accountantEmail).andExpect { status { isCreated() } }
        val code = invitesSent.codeFor(accountantEmail)
        accept(bffTokens(plainEmail), code).andExpect { jsonPath("$.code") { value("accountant_not_verified") } }
        accept(bffTokens(otherAccountantEmail), code).andExpect { jsonPath("$.code") { value("invitation_not_found") } }

        val second = body(invite(client, otherAccountantEmail))
        mvc
            .delete("/v1/delegations/invitations/${second["id"].asText()}") { header("Authorization", bearer(bffTokens(plainEmail))) }
            .andExpect { jsonPath("$.code") { value("invitation_not_found") } }
        mvc
            .delete("/v1/delegations/invitations/${second["id"].asText()}") { header("Authorization", bearer(client)) }
            .andExpect { status { isNoContent() } }
        accept(bffTokens(otherAccountantEmail), invitesSent.codeFor(otherAccountantEmail)).andExpect { status { isNotFound() } }
        accept(bffTokens(accountantEmail), code).andExpect { status { isCreated() } }
    }

    @Test
    fun `the exchange issues a short client token with the actor, the grant and no refresh token`() {
        val (client, accountant, grant) = granted()
        val result = body(exchange(accountant, grant["id"].asText()).andExpect { status { isOk() } })
        result["refresh_token"] shouldBe null
        result["issued_token_type"].asText() shouldBe "urn:ietf:params:oauth:token-type:access_token"
        val claims = SignedJWT.parse(result["access_token"].asText()).jwtClaimsSet
        claims.subject shouldBe grant["clientUserId"].asText()
        (claims.getClaim("act") as Map<*, *>)["sub"] shouldBe grant["accountantUserId"].asText()
        claims.getStringListClaim("scope") shouldContainExactly listOf("case:read", "documents:read")
        claims.getStringClaim("delegation_id") shouldBe grant["id"].asText()
        claims.getStringListClaim("countries") shouldContainExactly listOf("BG")
        (claims.getClaim("grant_exp") as Number).toLong() shouldBe
            java.time.Instant
                .parse(grant["expiresAt"].asText())
                .epochSecond
        (claims.expirationTime.time - claims.issueTime.time) shouldBe 5 * 60 * 1000L
        val record =
            jdbc
                .sql("select payload::text from outbox_event where subject = 'audit.decision.v1' and payload->>'resourceId' = ?")
                .param(grant["id"].asText())
                .query(String::class.java)
                .list()
                .map { json.readTree(it) }
                .last()
        record["permission"].asText() shouldBe "grant.use"
        record["relationship"].asText() shouldBe "delegate"
        mvc
            .get(
                "/v1/users/me",
            ) { header("Authorization", bearer(result)) }
            .andExpect { jsonPath("$.code") { value("owner_in_person_required") } }
        exchange(client, grant["id"].asText()).andExpect { jsonPath("$.error") { value("invalid_grant") } }
    }

    @Test
    fun `the exchange refuses scopes outside the grant, unknown grants and delegated subject tokens`() {
        val (_, accountant, grant) = granted()
        exchange(accountant, grant["id"].asText(), "case:read case:write").andExpect {
            status { isBadRequest() }
            jsonPath("$.error_description") { value("permission_missing") }
        }
        exchange(accountant, grant["id"].asText(), "case:read").andExpect { status { isOk() } }
        exchange(accountant, UUID.randomUUID().toString()).andExpect { jsonPath("$.error_description") { value("not_found") } }
        val delegated = body(exchange(accountant, grant["id"].asText()))
        exchange(delegated, grant["id"].asText()).andExpect { jsonPath("$.error_description") { value("subject_token_invalid") } }
    }

    @Test
    fun `revoking ends the exchange at once, publishes the event and authz check refuses the old token`() {
        val (client, accountant, grant) = granted()
        val delegated = body(exchange(accountant, grant["id"].asText()).andExpect { status { isOk() } })
        val case =
            mapOf(
                "type" to "case",
                "id" to UUID.randomUUID().toString(),
                "owner" to grant["clientUserId"].asText(),
                "taxYear" to 2025,
            )
        check(delegated, "case.read", case).andExpect { jsonPath("$.decision") { value("allow") } }

        mvc
            .delete(
                "/v1/delegations/${grant["id"].asText()}",
            ) { header("Authorization", bearer(client)) }
            .andExpect { status { isNoContent() } }
        val event = outbox("identity.grant.revoked.v1", grant["id"].asText()).single()
        event["reason"].asText() shouldBe "revoked"
        event["revokedBy"].asText() shouldBe grant["clientUserId"].asText()
        event["granteeKind"].asText() shouldBe "accountant"
        exchange(accountant, grant["id"].asText()).andExpect { jsonPath("$.error_description") { value("grant_expired") } }
        check(delegated, "case.read", case).andExpect {
            jsonPath("$.decision") { value("deny") }
            jsonPath("$.reason") { value("grant_expired") }
        }
        mvc
            .delete(
                "/v1/delegations/${grant["id"].asText()}",
            ) { header("Authorization", bearer(client)) }
            .andExpect { status { isNoContent() } }
        outbox("identity.grant.revoked.v1", grant["id"].asText()).size shouldBe 1
    }

    @Test
    fun `the accountant may end the grant they hold, a stranger is told it does not exist`() {
        val (_, accountant, grant) = granted()
        val (_, strangerEmail) = createUser(Role.ACCOUNTANT)
        mvc
            .delete("/v1/delegations/${grant["id"].asText()}") { header("Authorization", bearer(bffTokens(strangerEmail))) }
            .andExpect { jsonPath("$.code") { value("grant_not_found") } }
        mvc
            .delete(
                "/v1/delegations/${grant["id"].asText()}",
            ) { header("Authorization", bearer(accountant)) }
            .andExpect { status { isNoContent() } }
        outbox("identity.grant.revoked.v1", grant["id"].asText()).single()["revokedBy"].asText() shouldBe grant["accountantUserId"].asText()
    }

    @Test
    fun `the expiry job ends grants past their end and announces it`() {
        val (_, accountant, grant) = granted()
        val start = clock.instant()
        try {
            clock.set(java.time.Instant.parse(grant["expiresAt"].asText()))
            (grantService.expireDue() >= 1) shouldBe true
            outbox("identity.grant.revoked.v1", grant["id"].asText()).single()["reason"].asText() shouldBe "expired"
        } finally {
            clock.set(start)
        }
        exchange(accountant, grant["id"].asText()).andExpect { jsonPath("$.error_description") { value("grant_expired") } }
    }

    @Test
    fun `authz check answers for the caller's own token and refuses unknown permissions`() {
        val (_, email) = createUser()
        val tokens = bffTokens(email)
        val own = mapOf("type" to "case", "id" to UUID.randomUUID().toString(), "owner" to userId(email).toString(), "taxYear" to 2025)
        check(tokens, "case.read", own).andExpect {
            status { isOk() }
            jsonPath("$.decision") { value("allow") }
            jsonPath("$.relationship") { value("owner") }
        }
        check(
            tokens,
            "case.read",
            own + ("owner" to UUID.randomUUID().toString()),
        ).andExpect { jsonPath("$.reason") { value("not_found") } }
        check(tokens, "case.fly", own).andExpect { jsonPath("$.code") { value("unknown_permission") } }
    }

    @Test
    fun `clients without the exchange grant type cannot exchange`() {
        val (_, accountant, grant) = granted()
        val result =
            mvc.post("/oauth2/token") {
                with(httpBasic(props.clients.admin.id, props.clients.admin.secret!!))
                param("grant_type", "urn:ietf:params:oauth:grant-type:token-exchange")
                param("subject_token", accountant["access_token"].asText())
                param("subject_token_type", "urn:ietf:params:oauth:token-type:access_token")
                param("delegation_id", grant["id"].asText())
            }
        body(result)["error"].asText() shouldBe "unauthorized_client"
    }

    @Test
    fun `a grant names only the countries served here, checked again when it is accepted`() {
        val (_, clientEmail) = createUser()
        val (_, accountantEmail) = createUser(Role.ACCOUNTANT)
        val client = bffTokens(clientEmail)
        val terms = mapOf("scopes" to listOf("case:read"), "taxYears" to listOf(2025))
        invite(client, accountantEmail, terms + ("countries" to listOf("DE"))).andExpect {
            status { isBadRequest() }
            jsonPath("$.code") { value("countries_invalid") }
        }
        invite(client, accountantEmail, terms + ("countries" to listOf("bg")))
            .andExpect {
                status { isCreated() }
                jsonPath("$.countries[0]") { value("BG") }
            }
        // a country this environment stopped serving after the invitation was sent
        jdbc.sql("update delegation_invitation set countries = '{XT}' where client_user_id = ?").param(userId(clientEmail)).update()
        accept(bffTokens(accountantEmail), invitesSent.codeFor(accountantEmail)).andExpect {
            status { isConflict() }
            jsonPath("$.code") { value("countries_invalid") }
        }
    }

    @Test
    fun `with the custodian exchange off, a taxpayer_id is an unknown request`() {
        val (_, accountantEmail) = createUser(Role.ACCOUNTANT)
        mvc
            .post("/oauth2/token") {
                with(httpBasic(props.clients.bff.id, props.clients.bff.secret!!))
                param("grant_type", "urn:ietf:params:oauth:grant-type:token-exchange")
                param("subject_token", bffTokens(accountantEmail)["access_token"].asText())
                param("subject_token_type", "urn:ietf:params:oauth:token-type:access_token")
                param("taxpayer_id", UUID.randomUUID().toString())
            }.andExpect {
                status { isBadRequest() }
                jsonPath("$.error") { value("invalid_request") }
                jsonPath("$.error_description") { value("taxpayer_id") }
            }
    }

    private fun check(
        tokens: JsonNode,
        permission: String,
        resource: Map<String, Any?>,
    ): ResultActionsDsl =
        mvc.post("/v1/authz/check") {
            header("Authorization", bearer(tokens))
            contentType = MediaType.APPLICATION_JSON
            content = json.writeValueAsString(mapOf("permission" to permission, "resource" to resource))
        }
}
