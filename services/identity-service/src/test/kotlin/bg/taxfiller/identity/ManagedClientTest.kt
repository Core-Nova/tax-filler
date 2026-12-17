package bg.taxfiller.identity

import bg.taxfiller.identity.repository.WorkspaceRepository
import bg.taxfiller.security.Role
import com.fasterxml.jackson.databind.JsonNode
import io.kotest.matchers.shouldBe
import io.kotest.matchers.shouldNotBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.MediaType
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.httpBasic
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.ResultActionsDsl
import org.springframework.test.web.servlet.delete
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post
import org.springframework.test.web.servlet.request.RequestPostProcessor
import java.time.Duration
import java.util.UUID

/**
 * AC06 with `accountant.workspace_clients` (and the AC05 exchange) on: a workspace creates, lists, archives and invites
 * its managed clients; the client claims with the link and becomes an own account whose id is the taxpayer's, with a
 * grant for the workspace; the owner cannot delete their account while the workspace holds clients. The authorization
 * matrix: owner, preparer, viewer, another workspace, the personal tier, an exchanged token, the client after the claim,
 * a revoked grant. Synthetic data only.
 */
class ManagedClientTest : IdentityTestBase() {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun flagsOn(registry: DynamicPropertyRegistry) {
            registry.add("taxfiller.identity.flags.enabled") { "accountant.workspace_clients,identity.custodian_exchange" }
        }
    }

    @Autowired lateinit var workspaces: WorkspaceRepository

    @Autowired lateinit var claimsSent: CapturingClaimNotifier

    private data class Accountant(
        val id: UUID,
        val email: String,
        val workspace: UUID,
    )

    private fun accountant(): Accountant {
        val (id, email) = createUser(Role.ACCOUNTANT)
        return Accountant(id, email, workspaces.ownOf(id)!!)
    }

    /** The person's own token as the resource server sees it, with the tier claim of AC02. */
    private fun person(
        id: UUID,
        tier: String = "accountant",
    ): RequestPostProcessor =
        jwt().jwt {
            it
                .subject(id.toString())
                .claim("roles", listOf("TAX_USER", "ACCOUNTANT"))
                .claim("amr", listOf("pwd"))
                .claim("azp", "taxfiller-bff")
                .claim("tier", tier)
        }

    /** A custodian-like exchanged token: `act` set, so never a person in person. */
    private fun exchanged(
        taxpayer: UUID,
        actor: UUID,
        ws: UUID,
    ): RequestPostProcessor =
        jwt().jwt {
            it
                .subject(taxpayer.toString())
                .claim("act", mapOf("sub" to actor.toString(), "tier" to "accountant"))
                .claim("ws", ws.toString())
                .claim("azp", "taxfiller-bff")
        }

    private fun seat(
        workspace: UUID,
        user: UUID,
        role: String,
    ) {
        jdbc
            .sql("insert into workspace_member (workspace_id, user_id, role, added_at) values (?, ?, ?, now())")
            .params(workspace, user, role)
            .update()
    }

    private fun list(
        ws: UUID,
        who: RequestPostProcessor,
    ): ResultActionsDsl = mvc.get("/v1/workspaces/$ws/clients") { with(who) }

    private fun create(
        ws: UUID,
        who: RequestPostProcessor,
        name: String = "Клиент Пример",
        email: String? = null,
    ): ResultActionsDsl =
        mvc.post("/v1/workspaces/$ws/clients") {
            with(who)
            contentType = MediaType.APPLICATION_JSON
            content = json.writeValueAsString(mapOf("displayName" to name, "email" to email))
        }

    private fun action(
        ws: UUID,
        taxpayer: String,
        verb: String,
        who: RequestPostProcessor,
        body: Map<String, String>? = null,
    ): ResultActionsDsl =
        mvc.post("/v1/workspaces/$ws/clients/$taxpayer/$verb") {
            with(who)
            body?.let {
                contentType = MediaType.APPLICATION_JSON
                content = json.writeValueAsString(it)
            }
        }

    private fun claim(
        code: String,
        email: String,
        acceptTerms: Boolean = true,
    ): ResultActionsDsl =
        mvc.post("/v1/client-claims/accept") {
            contentType = MediaType.APPLICATION_JSON
            content =
                json.writeValueAsString(
                    mapOf("code" to code, "email" to email, "password" to PASSWORD, "acceptTerms" to acceptTerms, "channel" to "web"),
                )
        }

    private fun exchange(
        tokens: JsonNode,
        taxpayer: String,
    ): ResultActionsDsl =
        mvc.post("/oauth2/token") {
            with(httpBasic(props.clients.bff.id, props.clients.bff.secret!!))
            param("grant_type", "urn:ietf:params:oauth:grant-type:token-exchange")
            param("subject_token", tokens["access_token"].asText())
            param("subject_token_type", "urn:ietf:params:oauth:token-type:access_token")
            param("taxpayer_id", taxpayer)
        }

    private fun body(result: ResultActionsDsl): JsonNode = json.readTree(result.andReturn().response.contentAsString)

    private fun outbox(
        subject: String,
        taxpayer: String,
    ): List<JsonNode> =
        jdbc
            .sql("select payload::text from outbox_event where subject = ? and payload->>'taxpayerId' = ?")
            .params(subject, taxpayer)
            .query(String::class.java)
            .list()
            .map { json.readTree(it) }

    private fun invited(
        owner: Accountant,
        email: String,
    ): String {
        val client = body(create(owner.workspace, person(owner.id)).andExpect { status { isCreated() } })["taxpayerId"].asText()
        action(owner.workspace, client, "invite", person(owner.id), mapOf("email" to email)).andExpect { status { isAccepted() } }
        return client
    }

    @Test
    fun `the owner creates and lists clients, the label and address are stored encrypted and the event has ids only`() {
        val owner = accountant()
        val created = body(create(owner.workspace, person(owner.id), email = "client-a@example.test").andExpect { status { isCreated() } })
        created["status"].asText() shouldBe "active"
        created["invited"].asBoolean() shouldBe false
        val id = created["taxpayerId"].asText()
        list(owner.workspace, person(owner.id)).andExpect {
            status { isOk() }
            jsonPath("$.items.length()") { value(1) }
            jsonPath("$.items[0].taxpayerId") { value(id) }
            jsonPath("$.items[0].displayName") { value("Клиент Пример") }
            jsonPath("$.items[0].email") { doesNotExist() }
        }
        val row =
            jdbc
                .sql("select display_name_cipher || coalesce(email_cipher, '') from managed_client where taxpayer_id = ?::uuid")
                .param(id)
                .query(String::class.java)
                .single()
        row shouldNotContain "Клиент"
        row shouldNotContain "client-a"
        jdbc
            .sql("select kind from taxpayer where id = ?::uuid")
            .param(id)
            .query(String::class.java)
            .single() shouldBe "managed"
        val event = outbox("identity.taxpayer.created.v1", id).single()
        event["workspaceId"].asText() shouldBe owner.workspace.toString()
        event["actorId"].asText() shouldBe owner.id.toString()
        event.toString() shouldNotContain "@"
        event.toString() shouldNotContain "Клиент"
    }

    @Test
    fun `a created client is in custody, the owner gets a custodian token until it is archived`() {
        val owner = accountant()
        val tokens = bffTokens(owner.email)
        val client = body(create(owner.workspace, person(owner.id)))["taxpayerId"].asText()
        exchange(tokens, client).andExpect { status { isOk() } }
        body(action(owner.workspace, client, "archive", person(owner.id)).andExpect { status { isOk() } })["status"].asText() shouldBe
            "archived"
        outbox("identity.taxpayer.archived.v1", client).size shouldBe 1
        exchange(tokens, client).andExpect {
            status { isBadRequest() }
            jsonPath("$.error_description") { value("not_found") }
        }
        body(action(owner.workspace, client, "unarchive", person(owner.id)).andExpect { status { isOk() } })["status"].asText() shouldBe
            "active"
        exchange(tokens, client).andExpect { status { isOk() } }
    }

    @Test
    fun `members by role, other workspaces, the personal tier and exchanged tokens`() {
        val owner = accountant()
        val client = body(create(owner.workspace, person(owner.id)))["taxpayerId"].asText()
        val viewer = accountant()
        seat(owner.workspace, viewer.id, "viewer")
        val preparer = accountant()
        seat(owner.workspace, preparer.id, "preparer")
        val stranger = accountant()

        list(owner.workspace, person(viewer.id)).andExpect { status { isOk() } }
        create(owner.workspace, person(viewer.id)).andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value("permission_missing") }
        }
        action(owner.workspace, client, "archive", person(viewer.id)).andExpect { status { isForbidden() } }
        action(owner.workspace, client, "invite", person(viewer.id), mapOf("email" to "x@example.test")).andExpect {
            status { isForbidden() }
        }
        create(owner.workspace, person(preparer.id)).andExpect { status { isCreated() } }
        action(owner.workspace, client, "archive", person(preparer.id)).andExpect { status { isOk() } }

        list(owner.workspace, person(stranger.id)).andExpect {
            status { isNotFound() }
            jsonPath("$.code") { value("workspace_not_found") }
        }
        create(owner.workspace, person(stranger.id)).andExpect { status { isNotFound() } }
        action(owner.workspace, client, "archive", person(stranger.id)).andExpect { status { isNotFound() } }
        // the stranger's own workspace does not hold the owner's client
        action(stranger.workspace, client, "archive", person(stranger.id)).andExpect {
            status { isNotFound() }
            jsonPath("$.code") { value("client_not_found") }
        }
        list(UUID.randomUUID(), person(owner.id)).andExpect { status { isNotFound() } }
        list(owner.workspace, person(owner.id, tier = "personal")).andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value("tier_required") }
        }
        list(owner.workspace, exchanged(UUID.fromString(client), owner.id, owner.workspace)).andExpect { status { isNotFound() } }
        mvc.get("/v1/workspaces/${owner.workspace}/clients").andExpect { status { isUnauthorized() } }
    }

    @Test
    fun `the client claims with the link, an own account with the taxpayer's id, a grant for the workspace, data unchanged`() {
        val owner = accountant()
        val email = newEmail()
        val client = invited(owner, email)
        claimsSent.sent.last().inviterUserId shouldBe owner.id
        list(owner.workspace, person(owner.id)).andExpect { jsonPath("$.items[0].invited") { value(true) } }

        claim(claimsSent.codeFor(email), "someone-else@example.test").andExpect {
            status { isNotFound() }
            jsonPath("$.code") { value("claim_not_found") }
        }
        claim(claimsSent.codeFor(email), email, acceptTerms = false).andExpect { status { isBadRequest() } }
        val claimed = body(claim(claimsSent.codeFor(email), email.uppercase()).andExpect { status { isCreated() } })
        claimed["accountId"].asText() shouldBe client
        claimed["grantId"].isNull shouldBe false

        // the account signs in, its own taxpayer is the one the workspace made
        val tokens = bffTokens(email)
        val clientId = UUID.fromString(client)
        mvc.get("/v1/taxpayers/me") { header("Authorization", "Bearer ${tokens["access_token"].asText()}") }.andExpect {
            status { isOk() }
            jsonPath("$.id") { value(client) }
            jsonPath("$.kind") { value("self") }
        }
        jdbc
            .sql("select email_verified from app_user where id = ?")
            .param(clientId)
            .query(Boolean::class.java)
            .single() shouldBe true
        val given = body(mvc.get("/v1/delegations") { header("Authorization", "Bearer ${tokens["access_token"].asText()}") })["given"]
        val grant = given.single()
        grant["id"].asText() shouldBe claimed["grantId"].asText()
        jdbc
            .sql("select accountant_user_id from delegation_grant where id = ?::uuid")
            .param(grant["id"].asText())
            .query(UUID::class.java)
            .single() shouldBe owner.id
        outbox("identity.taxpayer.claimed.v1", client).single()["actorId"].asText() shouldBe client

        // the workspace keeps its label, no longer holds custody, and cannot archive or invite again
        list(owner.workspace, person(owner.id)).andExpect { jsonPath("$.items[0].status") { value("claimed") } }
        jdbc
            .sql("select email_cipher from managed_client where taxpayer_id = ?")
            .param(clientId)
            .query(String::class.java)
            .optional()
            .orElse(null) shouldBe null
        exchange(bffTokens(owner.email), client).andExpect { status { isBadRequest() } }
        action(owner.workspace, client, "archive", person(owner.id)).andExpect {
            status { isConflict() }
            jsonPath("$.code") { value("client_claimed") }
        }
        action(owner.workspace, client, "invite", person(owner.id), mapOf("email" to email)).andExpect { status { isConflict() } }
        // the client (in person) is not a member of the workspace
        list(owner.workspace, person(clientId, tier = "personal")).andExpect { status { isNotFound() } }
        // a used code works once
        claim(claimsSent.codeFor(email), email).andExpect { status { isNotFound() } }

        // the client may end the workspace's grant like any other
        mvc
            .delete("/v1/delegations/${grant["id"].asText()}") { header("Authorization", "Bearer ${tokens["access_token"].asText()}") }
            .andExpect { status { isNoContent() } }
        jdbc
            .sql("select status from delegation_grant where id = ?::uuid")
            .param(grant["id"].asText())
            .query(String::class.java)
            .single() shouldBe "revoked"
    }

    @Test
    fun `a claim is refused for an address with an account, an expired link, and a replaced link`() {
        val owner = accountant()
        val (_, taken) = createUser()
        invited(owner, taken)
        claim(claimsSent.codeFor(taken), taken).andExpect {
            status { isConflict() }
            jsonPath("$.code") { value("account_exists") }
        }

        val email = newEmail()
        val client = invited(owner, email)
        val first = claimsSent.codeFor(email)
        action(owner.workspace, client, "invite", person(owner.id), mapOf("email" to email)).andExpect { status { isAccepted() } }
        claimsSent.codeFor(email) shouldNotBe first
        claim(first, email).andExpect { status { isNotFound() } }
        clock.advance(Duration.ofDays(8))
        claim(claimsSent.codeFor(email), email).andExpect { status { isNotFound() } }
    }

    @Test
    fun `an archived client may still claim, the workspace then gets no grant`() {
        val owner = accountant()
        val email = newEmail()
        val client = invited(owner, email)
        action(owner.workspace, client, "archive", person(owner.id)).andExpect { status { isOk() } }
        val claimed = body(claim(claimsSent.codeFor(email), email).andExpect { status { isCreated() } })
        claimed.path("grantId").let { it.isNull || it.isMissingNode } shouldBe true
    }

    @Test
    fun `the owner cannot delete their account while the workspace holds unclaimed clients`() {
        val owner = accountant()
        val email = newEmail()
        invited(owner, email)
        val delete = {
            mvc.delete("/v1/users/me") {
                with(jwt().jwt { it.subject(owner.id.toString()).claim("roles", listOf("TAX_USER")) })
                contentType = MediaType.APPLICATION_JSON
                content = json.writeValueAsString(mapOf("password" to PASSWORD))
            }
        }
        delete().andExpect {
            status { isConflict() }
            jsonPath("$.code") { value("workspace_holds_clients") }
        }
        claim(claimsSent.codeFor(email), email).andExpect { status { isCreated() } }
        // only a claimed client is left: it is the client's own now, the workspace goes with the owner
        delete().andExpect { status { isAccepted() } }
        jdbc
            .sql("select count(*) from managed_client where workspace_id = ?")
            .param(owner.workspace)
            .query(Long::class.java)
            .single() shouldBe 0L
    }
}

/** AC06 with `accountant.workspace_clients` off (the default): every managed-client and claim route is 404. */
class ManagedClientOffTest : IdentityTestBase() {
    @Autowired lateinit var workspaces: WorkspaceRepository

    @Test
    fun `flag off, the routes do not exist`() {
        val (id, _) = createUser(Role.ACCOUNTANT)
        val ws = workspaces.ownOf(id)!!
        val who = jwt().jwt { it.subject(id.toString()).claim("roles", listOf("TAX_USER")).claim("tier", "accountant") }
        mvc.get("/v1/workspaces/$ws/clients") { with(who) }.andExpect {
            status { isNotFound() }
            jsonPath("$.code") { value("not_found") }
        }
        mvc
            .post("/v1/client-claims/accept") {
                contentType = MediaType.APPLICATION_JSON
                content =
                    json.writeValueAsString(
                        mapOf("code" to "x", "email" to "a@example.test", "password" to PASSWORD, "acceptTerms" to true),
                    )
            }.andExpect { status { isNotFound() } }
    }
}
