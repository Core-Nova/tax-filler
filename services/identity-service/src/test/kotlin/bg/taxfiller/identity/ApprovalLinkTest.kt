package bg.taxfiller.identity

import bg.taxfiller.identity.model.ApprovalVerifyOutcome
import bg.taxfiller.identity.repository.WorkspaceRepository
import bg.taxfiller.identity.service.ApprovalLinkVerificationService
import bg.taxfiller.security.Role
import com.fasterxml.jackson.databind.JsonNode
import com.nimbusds.jwt.SignedJWT
import io.kotest.matchers.collections.shouldContainExactlyInAnyOrder
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import io.kotest.matchers.string.shouldStartWith
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.MediaType
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.ResultActionsDsl
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post
import org.springframework.test.web.servlet.request.RequestPostProcessor
import java.time.Duration
import java.util.UUID
import java.util.concurrent.Callable
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors

/**
 * AC07 with `accountant.client_approval_link` (and AC06's `accountant.workspace_clients`) on: a workspace mails a managed
 * client a one-time link bound to one preparation; the page asks for a code mailed to the same address; the right code
 * uses the link once and gives an approval token only filing-service accepts. Issue, expiry, a newer link revoking the old
 * one, wrong-code lockout, code rate limit, the single-use race, replay (410) and the token refused here. Synthetic data.
 */
class ApprovalLinkTest : IdentityTestBase() {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun flagsOn(registry: DynamicPropertyRegistry) {
            registry.add("taxfiller.identity.flags.enabled") { "accountant.workspace_clients,accountant.client_approval_link" }
        }
    }

    @Autowired lateinit var workspaces: WorkspaceRepository

    @Autowired lateinit var mails: CapturingApprovalLinkNotifier

    @Autowired lateinit var verification: ApprovalLinkVerificationService

    private data class Workspace(
        val owner: UUID,
        val id: UUID,
    )

    private fun workspace(): Workspace {
        val (id, _) = createUser(Role.ACCOUNTANT)
        return Workspace(id, workspaces.ownOf(id)!!)
    }

    private fun person(id: UUID): RequestPostProcessor =
        jwt().jwt {
            it
                .subject(id.toString())
                .claim("roles", listOf("TAX_USER", "ACCOUNTANT"))
                .claim("amr", listOf("pwd"))
                .claim("azp", "taxfiller-bff")
                .claim("tier", "accountant")
        }

    private fun body(result: ResultActionsDsl): JsonNode = json.readTree(result.andReturn().response.contentAsString)

    private fun client(
        ws: Workspace,
        email: String? = "client-${UUID.randomUUID().toString().take(6)}@example.test",
    ): UUID {
        val created =
            mvc.post("/v1/workspaces/${ws.id}/clients") {
                with(person(ws.owner))
                contentType = MediaType.APPLICATION_JSON
                content = json.writeValueAsString(mapOf("displayName" to "Клиент Пример", "email" to email))
            }
        return UUID.fromString(body(created.andExpect { status { isCreated() } })["taxpayerId"].asText())
    }

    private fun issue(
        ws: Workspace,
        taxpayer: UUID,
        caseId: UUID = UUID.randomUUID(),
        who: RequestPostProcessor = person(ws.owner),
    ): ResultActionsDsl =
        mvc.post("/v1/workspaces/${ws.id}/clients/$taxpayer/approval-links") {
            with(who)
            contentType = MediaType.APPLICATION_JSON
            content =
                json.writeValueAsString(
                    mapOf(
                        "caseId" to caseId.toString(),
                        "caseVersion" to 4,
                        "preparationId" to UUID.randomUUID().toString(),
                    ),
                )
        }

    private fun step(
        path: String,
        token: String,
        code: String? = null,
    ): ResultActionsDsl =
        mvc.post("/v1/approval-links/$path") {
            contentType = MediaType.APPLICATION_JSON
            content = json.writeValueAsString(if (code == null) mapOf("token" to token) else mapOf("token" to token, "code" to code))
        }

    private fun linked(): Triple<Workspace, UUID, String> {
        val ws = workspace()
        val taxpayer = client(ws)
        issue(ws, taxpayer).andExpect { status { isCreated() } }
        return Triple(ws, taxpayer, mails.tokenFor(taxpayer))
    }

    private fun wrongCodeOf(right: String): String = if (right == "000000") "000001" else "000000"

    @Test
    fun `the owner sends a link bound to one preparation and the mail goes to the client's address`() {
        val ws = workspace()
        val taxpayer = client(ws, "approve-me@example.test")
        val caseId = UUID.randomUUID()
        body(issue(ws, taxpayer, caseId).andExpect { status { isCreated() } }).let {
            it["status"].asText() shouldBe "open"
            it["caseId"].asText() shouldBe caseId.toString()
            it["caseVersion"].asInt() shouldBe 4
            it.toString() shouldNotContain "approve-me"
        }
        val mail = mails.sent.last { it.taxpayerId == taxpayer }
        mail.email shouldBe "approve-me@example.test"
        mail.link!! shouldStartWith "${props.publicBaseUrl}/approve/"
        val token = mails.tokenFor(taxpayer)
        token.length shouldBe 64
        jdbc
            .sql("select count(*) from approval_link where token_hash = ? or token_hash like ?")
            .params(token, "%$token%")
            .query(Long::class.java)
            .single() shouldBe 0L
        mvc.get("/v1/workspaces/${ws.id}/clients/$taxpayer/approval-links") { with(person(ws.owner)) }.andExpect {
            status { isOk() }
            jsonPath("$.items[0].status") { value("open") }
            jsonPath("$.items[0].expired") { value(false) }
        }
    }

    @Test
    fun `viewers, exchanged tokens, other workspaces and clients without an address are refused`() {
        val ws = workspace()
        val taxpayer = client(ws)
        val viewer = workspace()
        jdbc
            .sql("insert into workspace_member (workspace_id, user_id, role, added_at) values (?, ?, 'viewer', now())")
            .params(ws.id, viewer.owner)
            .update()
        issue(ws, taxpayer, who = person(viewer.owner)).andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value("permission_missing") }
        }
        val exchanged =
            jwt().jwt {
                it.subject(taxpayer.toString()).claim("act", mapOf("sub" to ws.owner.toString())).claim("ws", ws.id.toString())
            }
        issue(ws, taxpayer, who = exchanged).andExpect { status { isNotFound() } }
        issue(workspace(), taxpayer).andExpect { status { isNotFound() } }
        issue(ws, client(ws, email = null)).andExpect {
            status { isConflict() }
            jsonPath("$.code") { value("client_contact_missing") }
        }
    }

    @Test
    fun `the page asks for a code, the right one gives an approval token once, a replay is 410`() {
        val (ws, taxpayer, token) = linked()
        body(step("open", token).andExpect { status { isOk() } })["codeSent"].asBoolean() shouldBe false
        step("code", token).andExpect { status { isAccepted() } }
        mails.sent.last { it.code != null }.email shouldBe mails.sent.last { it.link != null && it.taxpayerId == taxpayer }.email
        step("code", token).andExpect {
            status { isTooManyRequests() }
            jsonPath("$.code") { value("code_rate_limited") }
        }
        val answer = body(step("verify", token, mails.codeFor(taxpayer)).andExpect { status { isOk() } })
        val claims = SignedJWT.parse(answer["approvalToken"].asText()).jwtClaimsSet
        claims.subject shouldBe taxpayer.toString()
        claims.audience shouldBe listOf("taxfiller-approval-link")
        claims.getStringListClaim("amr") shouldContainExactlyInAnyOrder listOf("link", "otp")
        (claims.getJSONObjectClaim("act")["sub"] as String) shouldStartWith "link:"
        val listed = body(mvc.get("/v1/workspaces/${ws.id}/clients/$taxpayer/approval-links") { with(person(ws.owner)) })["items"][0]
        claims.getJSONObjectClaim("apl")["case"] shouldBe listed["caseId"].asText()
        claims.getJSONObjectClaim("apl")["id"] shouldBe listed["id"].asText()
        (claims.getJSONObjectClaim("apl")["ver"] as Number).toInt() shouldBe 4

        step("verify", token, mails.codeFor(taxpayer)).andExpect {
            status { isGone() }
            jsonPath("$.code") { value("approval_link_gone") }
        }
        step("open", token).andExpect { status { isGone() } }
        mvc.get("/v1/workspaces/${ws.id}/clients/$taxpayer/approval-links") { with(person(ws.owner)) }.andExpect {
            jsonPath("$.items[0].status") { value("used") }
        }
    }

    @Test
    fun `five wrong codes lock the link`() {
        val (_, taxpayer, token) = linked()
        step("code", token).andExpect { status { isAccepted() } }
        val wrong = wrongCodeOf(mails.codeFor(taxpayer))
        repeat(4) { attempt ->
            step("verify", token, wrong).andExpect {
                status { isBadRequest() }
                jsonPath("$.code") { value("code_invalid") }
                jsonPath("$.attemptsLeft") { value(4 - attempt) }
            }
        }
        step("verify", token, wrong).andExpect { status { isGone() } }
        step("verify", token, mails.codeFor(taxpayer)).andExpect { status { isGone() } }
    }

    @Test
    fun `a link expires after seven days and a code after ten minutes`() {
        val (_, taxpayer, token) = linked()
        step("code", token).andExpect { status { isAccepted() } }
        clock.advance(Duration.ofMinutes(11))
        step("verify", token, mails.codeFor(taxpayer)).andExpect {
            status { isBadRequest() }
            jsonPath("$.code") { value("code_expired") }
        }
        clock.advance(Duration.ofDays(7))
        step("open", token).andExpect { status { isGone() } }
    }

    @Test
    fun `a newer link for the same case revokes the open one, unknown and malformed tokens are 404`() {
        val ws = workspace()
        val taxpayer = client(ws)
        val caseId = UUID.randomUUID()
        issue(ws, taxpayer, caseId).andExpect { status { isCreated() } }
        val first = mails.tokenFor(taxpayer)
        issue(ws, taxpayer, caseId).andExpect { status { isCreated() } }
        step("open", first).andExpect { status { isGone() } }
        step("open", mails.tokenFor(taxpayer)).andExpect { status { isOk() } }
        step("open", "not-a-token").andExpect {
            status { isNotFound() }
            jsonPath("$.code") { value("approval_link_not_found") }
        }
        val forged = first.dropLast(4) + if (first.endsWith("AAAA")) "BBBB" else "AAAA"
        step("open", forged).andExpect { status { isNotFound() } }
    }

    @Test
    fun `of two requests with the right code at once exactly one gets the token`() {
        val (_, taxpayer, token) = linked()
        step("code", token).andExpect { status { isAccepted() } }
        val code = mails.codeFor(taxpayer)
        val start = CountDownLatch(1)
        val pool = Executors.newFixedThreadPool(2)
        val task =
            Callable {
                start.await()
                runCatching { verification.verify(token, code) }.getOrNull()
            }
        val futures = listOf(pool.submit(task), pool.submit(task))
        start.countDown()
        val results = futures.map { it.get() }
        pool.shutdown()
        results.count { it is ApprovalVerifyOutcome.Verified } shouldBe 1
        results.count { it == null } shouldBe 1
    }

    @Test
    fun `the approval token is no bearer token for identity`() {
        val (_, taxpayer, token) = linked()
        step("code", token).andExpect { status { isAccepted() } }
        val approval = body(step("verify", token, mails.codeFor(taxpayer)))["approvalToken"].asText()
        mvc.get("/v1/workspaces") { header("Authorization", "Bearer $approval") }.andExpect { status { isUnauthorized() } }
    }
}

/** AC07 with `accountant.client_approval_link` off (the default): the link routes do not exist. */
class ApprovalLinkOffTest : IdentityTestBase() {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun managedOnly(registry: DynamicPropertyRegistry) {
            registry.add("taxfiller.identity.flags.enabled") { "accountant.workspace_clients" }
        }
    }

    @Autowired lateinit var workspaces: WorkspaceRepository

    @Test
    fun `flag off, the routes do not exist`() {
        val (id, _) = createUser(Role.ACCOUNTANT)
        val ws = workspaces.ownOf(id)!!
        val who =
            jwt().jwt {
                it
                    .subject(
                        id.toString(),
                    ).claim("roles", listOf("TAX_USER"))
                    .claim("tier", "accountant")
                    .claim("amr", listOf("pwd"))
            }
        mvc
            .post("/v1/workspaces/$ws/clients/${UUID.randomUUID()}/approval-links") {
                with(who)
                contentType = MediaType.APPLICATION_JSON
                content = json.writeValueAsString(mapOf("caseId" to UUID.randomUUID().toString(), "caseVersion" to 1))
            }.andExpect {
                status { isNotFound() }
                jsonPath("$.code") { value("not_found") }
            }
        mvc
            .post("/v1/approval-links/open") {
                contentType = MediaType.APPLICATION_JSON
                content = json.writeValueAsString(mapOf("token" to "x".repeat(64)))
            }.andExpect { status { isNotFound() } }
    }
}
