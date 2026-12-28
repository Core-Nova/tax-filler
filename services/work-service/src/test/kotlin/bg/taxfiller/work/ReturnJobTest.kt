package bg.taxfiller.work

import bg.taxfiller.work.model.RuleDeadline
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.collections.shouldHaveSize
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import java.time.LocalDate
import java.util.concurrent.CompletableFuture
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference

/** The personal return job (AF59, AF60, `portal.journey` on): made on signing, the AML hold, following filing's approval. */
@SpringBootTest(properties = [CONSUMERS_OFF, RELAY_OFF, RETURN_FLAGS_ON, SWEEP_OFF])
@AutoConfigureMockMvc
@Import(TestBeans::class)
class ReturnJobTest : ReturnTestBase() {
    private val due = LocalDate.of(YEAR + 1, 4, 30)

    private fun packDeadline() {
        deadlines.byYear[YEAR] = listOf(RuleDeadline("annual_personal_return", setOf("personal_return"), YEAR.toString(), due))
    }

    @Test
    fun `signing makes the personal return job, due on the pack's date, with the case, held for AML`() {
        packDeadline()
        val firm = newFirm()
        val client = someone()
        val caseId = caseCreated(firm, client)
        signed(firm, client)

        val job = jobsOf(firm, client).single()
        job["data"]["due"].asText() shouldBe due.toString()
        job["data"]["caseId"].asText() shouldBe caseId
        job["data"]["holds"].map { it.asText() } shouldContainExactly listOf("aml")
        deadlines.tokens.last() shouldBe null

        val partner = partner(firm)
        move("jobs/${job["id"].asText()}", partner, "\"${job["version"].asInt()}\"", "in_progress").code shouldBe "job_on_hold"

        clientStatus(firm, client, "prospect", "client")
        val released = jobsOf(firm, client).single()
        released["data"].has("holds") shouldBe false
        move("jobs/${released["id"].asText()}", partner, "\"${released["version"].asInt()}\"", "in_progress").status shouldBe 200
    }

    @Test
    fun `a client already accepted is not held, and a case announced later is linked to the job`() {
        packDeadline()
        val firm = newFirm()
        val client = someone()
        clientStatus(firm, client, "prospect", "client")
        signed(firm, client)
        val job = jobsOf(firm, client).single()
        job["data"].has("holds") shouldBe false
        job["data"].has("caseId") shouldBe false

        val caseId = caseCreated(firm, client)
        jobsOf(firm, client).single()["data"]["caseId"].asText() shouldBe caseId
    }

    @Test
    fun `a case announced while the job is being made is linked to it`() {
        packDeadline()
        val firm = newFirm()
        val client = someone()
        val caseId = someone()
        val announced = AtomicReference<CompletableFuture<Void>>()
        deadlines.meanwhile.set {
            val other = CompletableFuture.runAsync { caseCreated(firm, client, caseId) }
            announced.set(other)
            // it either ends now, unseen by the job, or waits until the job is there
            runCatching { other.get(1, TimeUnit.SECONDS) }
        }
        signed(firm, client)
        announced.get().get(10, TimeUnit.SECONDS)
        jobsOf(firm, client).single()["data"].path("caseId").asText() shouldBe caseId
    }

    @Test
    fun `another service is not a personal return`() {
        val firm = newFirm()
        val client = someone()
        caseCreated(firm, client)
        signed(firm, client, serviceKey = "vat")
        val job = jobsOf(firm, client).single()
        job["data"].has("caseId") shouldBe false
        job["data"].has("holds") shouldBe false
    }

    @Test
    fun `the job follows filing's approval and the return filed is told to the contacts who approve`() {
        packDeadline()
        val firm = newFirm()
        val client = someone()
        val contact = contact(firm, client, listOf("approve"))
        clientStatus(firm, client, "prospect", "client")
        val caseId = caseCreated(firm, client)
        signed(firm, client)
        val jobId = jobsOf(firm, client).single()["id"].asText()

        returns.onCaseAwaitingApproval(
            event(
                "case.awaiting_approval",
                caseEvent(
                    caseId,
                    firm,
                    mapOf(
                        "taxpayerId" to someone(),
                        "version" to 4,
                    ),
                ),
            ),
        )
        jobsOf(firm, client).single()["status"]["key"].asText() shouldBe "client_approval"
        val portal = get("portal/returns?client=$client", contact).body!!["items"].single()
        portal["status"].asText() shouldBe "awaiting_approval"
        portal["caseId"].asText() shouldBe caseId
        portal["year"].asInt() shouldBe YEAR
        val approvalId = portal["approvalId"].asText()
        outboxWhere("work.approval.requested.v1", "approvalId", approvalId).single()["caseId"].asText() shouldBe caseId

        val owner = someone()
        returns.onCaseApproved(
            event(
                "case.approved",
                caseEvent(
                    caseId,
                    firm,
                    mapOf(
                        "taxpayerId" to someone(),
                        "version" to 4,
                        "actorId" to owner,
                    ),
                ),
            ),
        )
        jobsOf(firm, client).single()["status"]["key"].asText() shouldBe "ready_to_file"
        outboxWhere("work.approval.answered.v1", "approvalId", approvalId).single()["actorId"].asText() shouldBe owner
        get("portal/returns?client=$client", contact).body!!["items"].single()["status"].asText() shouldBe "approved"

        val job = get("jobs/$jobId", partner(firm)).body!!
        val filed =
            move(
                "jobs/$jobId",
                partner(firm),
                "\"${job["version"].asInt()}\"",
                "filed",
                mapOf(
                    "nraNumber" to "TEST-0001",
                    "filedAt" to "2027-03-01T10:00:00+02:00",
                ),
            )
        filed.status shouldBe 200
        val mine = get("portal/returns?client=$client", contact).body!!["items"].single()
        mine["status"].asText() shouldBe "filed"
        mine["nraNumber"].asText() shouldBe "TEST-0001"
        notices("work.return.filed", "jobId", jobId).single()["recipientIds"].map { it.asText() } shouldBe listOf(contact.sub)
        outboxWhere("work.job.status_changed.v1", "jobId", jobId).last()["caseId"].asText() shouldBe caseId
    }

    @Test
    fun `the portal's returns are the contact's own client group only`() {
        val firm = newFirm()
        val client = someone()
        caseCreated(firm, client)
        signed(firm, client)
        val stranger = contact(firm, someone(), listOf("upload"))
        get("portal/returns?client=$client", stranger).status shouldBe 404
        get("portal/returns", contact(firm, client, emptyList())).status shouldBe 400
        get("portal/returns?client=$client", contact(firm, client, emptyList())).body!!["items"] shouldHaveSize 1
    }

    @Test
    fun `a redelivered approval event changes nothing twice`() {
        val firm = newFirm()
        val client = someone()
        clientStatus(firm, client, "prospect", "client")
        val caseId = caseCreated(firm, client)
        signed(firm, client)
        val payload = caseEvent(caseId, firm, mapOf("taxpayerId" to someone(), "version" to 4))
        returns.onCaseAwaitingApproval(event("case.awaiting_approval", payload))
        returns.onCaseAwaitingApproval(event("case.awaiting_approval", payload))
        val jobId = jobsOf(firm, client).single()["id"].asText()
        outboxWhere("work.approval.requested.v1", "jobId", jobId) shouldHaveSize 1
        returns.onCaseApproved(event("case.approved", caseEvent(someone(), firm, mapOf("taxpayerId" to someone(), "version" to 1))))
        outboxWhere("work.approval.answered.v1", "firmId", firm).shouldBeEmpty()
    }

    @Test
    fun `an approval read before the event that asks for it still makes the job ready to file`() {
        val firm = newFirm()
        val client = someone()
        clientStatus(firm, client, "prospect", "client")
        val caseId = caseCreated(firm, client)
        signed(firm, client)
        val owner = someone()
        val asked = caseEvent(caseId, firm, mapOf("taxpayerId" to owner, "version" to 4))
        val given = caseEvent(caseId, firm, mapOf("taxpayerId" to owner, "version" to 5, "actorId" to owner))
        returns.onCaseApproved(event("case.approved", given))
        returns.onCaseAwaitingApproval(event("case.awaiting_approval", asked))
        val job = jobsOf(firm, client).single()
        job["status"]["key"].asText() shouldBe "ready_to_file"
        outboxWhere("work.approval.requested.v1", "jobId", job["id"].asText()) shouldHaveSize 1
        val answered = outboxWhere("work.approval.answered.v1", "firmId", firm).single()
        answered["actorId"].asText() shouldBe owner
        answered["caseId"].asText() shouldBe caseId
    }

    @Test
    fun `an approval step from before the case came back for changes moves nothing`() {
        val firm = newFirm()
        val client = someone()
        clientStatus(firm, client, "prospect", "client")
        val caseId = caseCreated(firm, client)
        signed(firm, client)
        val before = jobsOf(firm, client).single()["status"]["key"].asText()
        val owner = someone()
        val at = { seconds: Long, extra: Map<String, Any?> ->
            caseEvent(caseId, firm, extra + ("occurredAt" to TEST_NOW.plusSeconds(seconds).toString()))
        }
        val back = mapOf("from" to "approved", "to" to "in_progress", "version" to 6, "actorId" to owner)
        returns.onCaseStatusChanged(event("case.status_changed", at(60, back)))
        returns.onCaseAwaitingApproval(event("case.awaiting_approval", at(10, mapOf("taxpayerId" to owner, "version" to 4))))
        val given = mapOf("taxpayerId" to owner, "version" to 5, "actorId" to owner)
        returns.onCaseApproved(event("case.approved", at(20, given)))
        val job = jobsOf(firm, client).single()
        job["status"]["key"].asText() shouldBe before
        outboxWhere("work.approval.requested.v1", "jobId", job["id"].asText()).shouldBeEmpty()

        returns.onCaseApproved(event("case.approved", at(90, given + ("version" to 7))))
        jobsOf(firm, client).single()["status"]["key"].asText() shouldBe "ready_to_file"
    }

    @Test
    fun `an approval the firm opened by hand is reused, not doubled`() {
        val firm = newFirm()
        val client = someone()
        clientStatus(firm, client, "prospect", "client")
        val caseId = caseCreated(firm, client)
        signed(firm, client)
        val preparer = accountant(firm)
        val reviewer = accountant(firm)
        var job = jobsOf(firm, client).single()
        val jobId = job["id"].asText()
        val edit = mapOf("preparerId" to preparer.sub, "reviewerId" to reviewer.sub)
        patch("jobs/$jobId", partner(firm), "\"${job["version"].asInt()}\"", edit).status shouldBe 200
        var step = get("jobs/$jobId", preparer)
        step = move("jobs/$jobId", preparer, step.ifMatch(), "in_progress").also { it.status shouldBe 200 }
        move("jobs/$jobId", preparer, step.ifMatch(), "review").status shouldBe 200
        val byHand = create("approvals", reviewer, mapOf("jobId" to jobId, "clientId" to client, "title" to "Example approval"))
        byHand.status shouldBe 201
        jobsOf(firm, client).single()["status"]["key"].asText() shouldBe "client_approval"

        returns.onCaseAwaitingApproval(
            event(
                "case.awaiting_approval",
                caseEvent(
                    caseId,
                    firm,
                    mapOf(
                        "taxpayerId" to someone(),
                        "version" to 4,
                    ),
                ),
            ),
        )
        val approvals = get("approvals?job=$jobId", reviewer).body!!["items"].toList()
        approvals shouldHaveSize 1
        approvals.single()["data"]["caseId"].asText() shouldBe caseId

        returns.onCaseApproved(event("case.approved", caseEvent(caseId, firm, mapOf("taxpayerId" to someone(), "version" to 4))))
        get("approvals/${byHand.id}", reviewer).body!!["status"]["key"].asText() shouldBe "approved"
        jobsOf(firm, client).single()["status"]["key"].asText() shouldBe "ready_to_file"
    }
}
