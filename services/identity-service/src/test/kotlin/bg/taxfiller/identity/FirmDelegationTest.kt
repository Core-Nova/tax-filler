package bg.taxfiller.identity

import bg.taxfiller.identity.service.DelegatedTokenService
import bg.taxfiller.identity.service.ExchangeOutcome
import bg.taxfiller.security.Role
import bg.taxfiller.security.authz.DenyReason
import bg.taxfiller.security.authz.Subject
import com.fasterxml.jackson.databind.JsonNode
import com.nimbusds.jwt.SignedJWT
import io.kotest.matchers.shouldBe
import io.kotest.matchers.types.shouldBeInstanceOf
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

/** AX04: a client's grant to a whole firm, accepted by a partner and used by the firm's working members. */
class FirmDelegationTest : FirmTestBase() {
    @Autowired lateinit var invitesSent: CapturingInvitationNotifier

    @Autowired lateinit var exchanges: DelegatedTokenService

    private fun inviteAccountant(
        client: UUID,
        email: String,
    ) = mvc
        .post("/v1/delegations/invitations") {
            with(self(client))
            contentType = MediaType.APPLICATION_JSON
            content =
                json.writeValueAsString(
                    mapOf(
                        "email" to email,
                        "scopes" to listOf("case:read"),
                        "taxYears" to listOf(2025),
                        "lastDay" to LocalDate.now(clock.withZone(ZoneId.of("Europe/Sofia"))).plusMonths(2).toString(),
                    ),
                )
        }.andExpect { status { isCreated() } }

    private fun acceptForFirm(
        caller: UUID,
        code: String,
    ): ResultActionsDsl =
        mvc.post("/v1/delegations/invitations/accept") {
            with(self(caller))
            contentType = MediaType.APPLICATION_JSON
            content = json.writeValueAsString(mapOf("code" to code, "forFirm" to true))
        }

    private fun exchange(
        tokens: JsonNode,
        grantId: String,
    ): ResultActionsDsl =
        mvc.post("/oauth2/token") {
            with(httpBasic(props.clients.bff.id, props.clients.bff.secret!!))
            param("grant_type", "urn:ietf:params:oauth:grant-type:token-exchange")
            param("subject_token", tokens["access_token"].asText())
            param("subject_token_type", "urn:ietf:params:oauth:token-type:access_token")
            param("delegation_id", grantId)
        }

    /** The grant events in the outbox for [grantId] (they carry no firm id, so the base class's lookup does not fit). */
    private fun grantEvents(
        subject: String,
        grantId: String,
    ): List<JsonNode> =
        jdbc
            .sql("select payload::text from outbox_event where subject = ? and payload->>'grantId' = ?")
            .params(subject, grantId)
            .query(String::class.java)
            .list()
            .map { json.readTree(it) }

    /** A firm with a partner, a client's grant accepted for the firm; returns (partner, firm, grant). */
    private fun firmGrant(): Triple<Account, String, JsonNode> {
        val partner = accountWithSecondFactor(Role.ACCOUNTANT)
        val firm = createFirm(partner)
        val (client, _) = createUser()
        inviteAccountant(client, partner.email)
        val grant = body(acceptForFirm(partner.id, invitesSent.codeFor(partner.email)).andExpect { status { isCreated() } })
        return Triple(partner, firm, grant)
    }

    @Test
    fun `a partner accepts for the firm, and another working member acts for the client`() {
        val (partner, firm, grant) = firmGrant()
        grant["granteeKind"].asText() shouldBe "firm"
        grant["firmId"].asText() shouldBe firm
        grant["accountantUserId"].asText() shouldBe partner.id.toString()
        val created = grantEvents("identity.grant.created.v1", grant["id"].asText()).single()
        created["granteeKind"].asText() shouldBe "firm"
        created["accountantUserId"].asText() shouldBe partner.id.toString()
        created.has("firmId") shouldBe false

        val assistant = accountWithSecondFactor()
        join(partner, firm, assistant.id, assistant.email, "assistant")
        val held = body(mvc.get("/v1/delegations") { with(self(assistant.id)) }.andExpect { status { isOk() } })["held"]
        held.single()["id"].asText() shouldBe grant["id"].asText()
        val issued = body(exchange(signIn(assistant), grant["id"].asText()).andExpect { status { isOk() } })
        val claims = SignedJWT.parse(issued["access_token"].asText()).jwtClaimsSet
        claims.subject shouldBe grant["clientUserId"].asText()
        (claims.getClaim("act") as Map<*, *>)["sub"] shouldBe assistant.id.toString()
    }

    @Test
    fun `reception, a deactivated member and an outsider cannot use the firm's grant`() {
        val (partner, firm, grant) = firmGrant()
        val desk = accountWithSecondFactor()
        join(partner, firm, desk.id, desk.email, "reception")
        exchange(signIn(desk), grant["id"].asText()).andExpect {
            status { isBadRequest() }
            jsonPath("$.error_description") { value("permission_missing") }
        }
        val outsider = accountWithSecondFactor(Role.ACCOUNTANT)
        createFirm(outsider)
        exchange(signIn(outsider), grant["id"].asText()).andExpect { jsonPath("$.error_description") { value("not_found") } }

        val helper = accountWithSecondFactor()
        join(partner, firm, helper.id, helper.email, "assistant")
        mvc
            .post("/v1/members/${membershipId(firm, helper.id)}/transitions") {
                with(member(partner.id, firm, "partner"))
                contentType = MediaType.APPLICATION_JSON
                content = """{"to":"inactive"}"""
            }.andExpect { status { isOk() } }
        val asHelper = Subject.Person(sub = helper.id.toString(), amr = setOf("pwd", "otp", "mfa"), azp = "taxfiller-bff")
        val outcome = exchanges.exchange(asHelper, grant["id"].asText(), emptySet())
        outcome.shouldBeInstanceOf<ExchangeOutcome.Refused>().reason shouldBe DenyReason.GRANT_EXPIRED
    }

    @Test
    fun `only a partner or an accountant of the active firm accepts for it`() {
        val partner = accountWithSecondFactor(Role.ACCOUNTANT)
        val firm = createFirm(partner)
        val (desk, deskEmail) = createUser(Role.ACCOUNTANT)
        join(partner, firm, desk, deskEmail, "reception")
        val (loner, lonerEmail) = createUser(Role.ACCOUNTANT)
        val (client, _) = createUser()
        inviteAccountant(client, deskEmail)
        acceptForFirm(desk, invitesSent.codeFor(deskEmail)).andExpect { jsonPath("$.code") { value("permission_missing") } }
        inviteAccountant(client, lonerEmail)
        acceptForFirm(loner, invitesSent.codeFor(lonerEmail)).andExpect { jsonPath("$.code") { value("permission_missing") } }
    }

    @Test
    fun `the firm's partner ends a firm grant, other members cannot`() {
        val (partner, firm, grant) = firmGrant()
        val (staff, staffEmail) = createUser()
        join(partner, firm, staff, staffEmail, "accountant")
        mvc.delete("/v1/delegations/${grant["id"].asText()}") { with(self(staff)) }.andExpect {
            status { isNotFound() }
            jsonPath("$.code") { value("grant_not_found") }
        }
        mvc.delete("/v1/delegations/${grant["id"].asText()}") { with(self(partner.id)) }.andExpect { status { isNoContent() } }
        val ended = body(mvc.get("/v1/delegations") { with(self(partner.id)) })["held"].single()
        ended["status"].asText() shouldBe "revoked"
        val event = grantEvents("identity.grant.revoked.v1", grant["id"].asText()).single()
        event["granteeKind"].asText() shouldBe "firm"
        event["revokedBy"].asText() shouldBe partner.id.toString()
    }
}
