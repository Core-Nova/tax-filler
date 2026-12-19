package bg.taxfiller.filing

import bg.taxfiller.filing.model.LinkClaims
import bg.taxfiller.filing.model.LinkDecision
import bg.taxfiller.filing.model.LinkDecisionKind
import bg.taxfiller.filing.model.TaxCase
import bg.taxfiller.filing.service.ApprovalLinkCaseService
import com.nimbusds.jwt.JWTClaimsSet
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.http.MediaType
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.ResultActionsDsl
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post
import java.time.Instant
import java.util.Date
import java.util.UUID
import java.util.concurrent.Callable
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors

/** Helpers of the AC07 tests: a managed taxpayer's case sent to the client, and identity's approval tokens for it. */
abstract class ApprovalLinkTestBase : StatusTestBase() {
    protected data class Sent(
        val taxpayer: String,
        val workspace: UUID,
        val case: TaxCase,
    )

    /** A complete managed case in `awaiting_client_approval`, with its result stored for the version. */
    protected fun sentToClient(): Sent {
        val taxpayer = user()
        val case = completeCase(taxpayer)
        transition(case.id, bearer(taxpayer), "ready_for_review").andExpect { status { isOk() } }
        transition(case.id, bearer(taxpayer), "awaiting_client_approval").andExpect { status { isOk() } }
        mvc.get("/v1/cases/${case.id}/computation") { header("Authorization", bearer(taxpayer)) }.andExpect { status { isOk() } }
        val workspace = UUID.randomUUID()
        jdbc.sql("update tax_case set workspace_id = ? where id = ?").params(workspace, case.id).update()
        return Sent(taxpayer, workspace, cases.find(case.id)!!)
    }

    /** The approval token identity-service would issue for link [linkId] bound to [sent] (overrides for the bad cases). */
    protected fun approvalToken(
        sent: Sent,
        linkId: UUID = UUID.randomUUID(),
        version: Int = sent.case.version,
        subject: String = sent.taxpayer,
        audience: String = "taxfiller-approval-link",
    ): String =
        tokens.sign(
            JWTClaimsSet
                .Builder()
                .subject(subject)
                .issuer(tokens.issuer)
                .audience(audience)
                // test-quality: allow-clock token is validated against the real time by the resource server
                .issueTime(Date.from(Instant.now().minusSeconds(1)))
                // test-quality: allow-clock token is validated against the real time by the resource server
                .expirationTime(Date.from(Instant.now().plusSeconds(600)))
                .claim("act", mapOf("sub" to "link:$linkId"))
                .claim("amr", listOf("link", "otp"))
                .claim("roles", emptyList<String>())
                .claim(
                    "apl",
                    mapOf(
                        "id" to linkId.toString(),
                        "case" to sent.case.id.toString(),
                        "ver" to version,
                        "ws" to sent.workspace.toString(),
                    ),
                ).build(),
        )

    protected fun view(token: String?): ResultActionsDsl =
        mvc.get("/v1/approval-link/case") { token?.let { header("X-Approval-Token", it) } }

    protected fun decide(
        token: String,
        decision: String,
        reason: String? = null,
    ): ResultActionsDsl =
        mvc.post("/v1/approval-link/decision") {
            header("X-Approval-Token", token)
            contentType = MediaType.APPLICATION_JSON
            content = json.writeValueAsString(mapOf("decision" to decision, "reason" to reason))
        }
}

/**
 * AC07 with `accountant.client_approval_link` on: a managed client reads the bound return and approves or declines it
 * with identity's approval token. Bound to one preparation (a change revokes), single use (replay and race: 410), the
 * token accepted only on these routes and only here, the approval recorded as the taxpayer's with the link as audit actor.
 */
@SpringBootTest(properties = ["taxfiller.filing.consumer-enabled=false", "taxfiller.filing.flags.enabled=accountant.client_approval_link"])
@AutoConfigureMockMvc
@Import(FilingTestBeans::class)
class ApprovalLinkCaseTest : ApprovalLinkTestBase() {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { FilingTestDatabase.url }
            registry.add("spring.flyway.default-schema") { FilingTestDatabase.schema }
        }
    }

    @Autowired lateinit var service: ApprovalLinkCaseService

    @Test
    fun `the link shows the bound return and its result, nothing personal`() {
        val sent = sentToClient()
        val answer =
            view(approvalToken(sent))
                .andExpect {
                    status { isOk() }
                    header { string("Cache-Control", "no-store") }
                    jsonPath("$.caseId") { value(sent.case.id.toString()) }
                    jsonPath("$.version") { value(sent.case.version) }
                    jsonPath("$.status") { value("awaiting_client_approval") }
                    jsonPath("$.currency") { value(sent.case.currency) }
                }.andReturn()
                .response.contentAsString
        answer shouldNotContain "egn"
        answer shouldNotContain "iban"
    }

    @Test
    fun `no token, a person's token, another audience or another taxpayer are refused`() {
        val sent = sentToClient()
        view(null).andExpect { status { isUnauthorized() } }
        view(tokens.user(sent.taxpayer)).andExpect { status { isUnauthorized() } }
        view(approvalToken(sent, audience = "taxfiller-api")).andExpect { status { isUnauthorized() } }
        view(approvalToken(sent, subject = user())).andExpect {
            status { isNotFound() }
            jsonPath("$.code") { value("case_not_found") }
        }
        // the approval token is no bearer token anywhere else
        mvc.get("/v1/cases/${sent.case.id}") { header("Authorization", "Bearer ${approvalToken(sent)}") }.andExpect {
            status { isUnauthorized() }
        }
    }

    @Test
    fun `approving is the taxpayer's approval, announced, audited with the link as actor, and once only`() {
        val sent = sentToClient()
        val linkId = UUID.randomUUID()
        val token = approvalToken(sent, linkId)
        decide(token, "approve").andExpect {
            status { isOk() }
            jsonPath("$.status") { value("approved") }
            jsonPath("$.decision") { value("approve") }
        }
        val approved = cases.find(sent.case.id)!!
        approved.approval!!.by.toString() shouldBe sent.taxpayer
        approved.version shouldBe sent.case.version
        outbox("case.approved", sent.case.id).single()["actorId"].asText() shouldBe sent.taxpayer
        val record =
            jdbc
                .sql(
                    "select payload::text from outbox_event where subject = 'audit.decision.v1' and payload->>'resourceId' = ? " +
                        "and payload->>'permission' = 'filing.approve'",
                ).param(sent.case.id.toString())
                .query(String::class.java)
                .single()
                .let { json.readTree(it) }
        record["actor"].asText() shouldBe "link:$linkId"
        record["subject"].asText() shouldBe sent.taxpayer
        record["bundle"].asText() shouldBe "approval_link"
        jdbc
            .sql("select decision || ' ' || amr from link_decision where link_id = ?")
            .param(linkId)
            .query(String::class.java)
            .single() shouldBe "approve link otp"

        decide(token, "approve").andExpect {
            status { isGone() }
            jsonPath("$.code") { value("approval_link_used") }
        }
        view(token).andExpect { status { isGone() } }
    }

    @Test
    fun `declining needs a reason and sends the return back with it`() {
        val sent = sentToClient()
        val token = approvalToken(sent)
        decide(token, "decline").andExpect {
            status { isBadRequest() }
            jsonPath("$.code") { value("validation_failed") }
        }
        decide(token, "approve", reason = "x").andExpect { status { isBadRequest() } }
        decide(token, "decline", reason = "Липсва един документ").andExpect {
            status { isOk() }
            jsonPath("$.status") { value("in_progress") }
        }
        cases.find(sent.case.id)!!.statusNote shouldBe "Липсва един документ"
        outbox("case.approved", sent.case.id).size shouldBe 0
    }

    @Test
    fun `a change to the return after the link was sent revokes it`() {
        val sent = sentToClient()
        val token = approvalToken(sent)
        view(approvalToken(sent, version = sent.case.version - 1)).andExpect {
            status { isGone() }
            jsonPath("$.code") { value("approval_link_revoked") }
        }
        putAnswer(sent.case.id, bearer(sent.taxpayer)).andExpect { status { isOk() } }
        view(token).andExpect {
            status { isGone() }
            jsonPath("$.code") { value("approval_link_revoked") }
        }
        decide(token, "approve").andExpect { status { isGone() } }
        statusOf(sent.case.id) shouldBe "in_progress"
    }

    @Test
    fun `of two decisions at once exactly one is recorded`() {
        val sent = sentToClient()
        val linkId = UUID.randomUUID()
        val claims =
            LinkClaims(
                linkId,
                UUID.fromString(sent.taxpayer),
                sent.case.id,
                sent.case.version,
                null,
                sent.workspace,
                "link:$linkId",
                setOf("link", "otp"),
            )
        val start = CountDownLatch(1)
        val pool = Executors.newFixedThreadPool(2)
        val task =
            Callable {
                start.await()
                runCatching { service.decide(claims, LinkDecision(LinkDecisionKind.APPROVE, null)) }.isSuccess
            }
        val futures = listOf(pool.submit(task), pool.submit(task))
        start.countDown()
        val results = futures.map { it.get() }
        pool.shutdown()
        results.count { it } shouldBe 1
        jdbc
            .sql("select count(*) from link_decision where case_id = ?")
            .param(sent.case.id)
            .query(Long::class.java)
            .single() shouldBe 1L
    }
}

/** AC07 with the flag off (the default): the link routes do not exist, whatever the token. */
@SpringBootTest(properties = ["taxfiller.filing.consumer-enabled=false"])
@AutoConfigureMockMvc
@Import(FilingTestBeans::class)
class ApprovalLinkCaseOffTest : ApprovalLinkTestBase() {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { FilingTestDatabase.url }
            registry.add("spring.flyway.default-schema") { FilingTestDatabase.schema }
        }
    }

    @Test
    fun `flag off, 404`() {
        val sent = sentToClient()
        view(approvalToken(sent)).andExpect { status { isNotFound() } }
        decide(approvalToken(sent), "approve").andExpect { status { isNotFound() } }
        statusOf(sent.case.id) shouldBe "awaiting_client_approval"
    }
}
