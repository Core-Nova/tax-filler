package bg.taxfiller.work

import bg.taxfiller.messaging.ClientAccessChanged
import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.NotifyContract
import bg.taxfiller.messaging.PracticeEvents
import bg.taxfiller.messaging.ProposalSigned
import com.fasterxml.jackson.databind.JsonNode
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.collections.shouldContainExactlyInAnyOrder
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import java.util.UUID

/** AX11: what a work event itself tells, to whom, and never to whoever made the change. */
class WorkNoticesTest : WorkTestBase() {
    private fun notices(
        firm: String,
        key: String,
    ): List<JsonNode> = outboxWhere(NotifyContract.REQUESTED, "eventKey", "work.$key").filter { it["firmId"].asText() == firm }

    private fun told(
        firm: String,
        key: String,
    ): List<List<String>> = notices(firm, key).map { notice -> notice["recipientIds"].map { it.asText() } }

    private fun jobInReview(
        preparer: Member,
        reviewer: Member,
        client: String,
        entity: String,
    ): Answer {
        val job = newJob(preparer, client, mapOf("entityId" to entity, "preparerId" to preparer.sub, "reviewerId" to reviewer.sub))
        val started = move("jobs/${job.id}", preparer, job.ifMatch(), "in_progress")
        return move("jobs/${job.id}", preparer, started.ifMatch(), "review").also { it.status shouldBe 200 }
    }

    @Test
    fun `a job is told to whoever is newly put on it, not to who gave it or had it already`() {
        val firm = newFirm()
        val partner = partner(firm)
        val first = accountant(firm)
        val second = accountant(firm)
        val job = newJob(partner, extra = mapOf("preparerId" to first.sub, "title" to "Example Secret Title"))
        told(firm, "job.assigned") shouldContainExactly listOf(listOf(first.sub))
        val changed = patch("jobs/${job.id}", partner, job.ifMatch(), mapOf("reviewerId" to second.sub)).also { it.status shouldBe 200 }
        told(firm, "job.assigned") shouldContainExactly listOf(listOf(first.sub), listOf(second.sub))
        patch("jobs/${job.id}", partner, changed.ifMatch(), mapOf("reviewerId" to partner.sub)).status shouldBe 200
        told(firm, "job.assigned").size shouldBe 2
        val notice = notices(firm, "job.assigned").first()
        notice["refs"]["jobId"].asText() shouldBe job.id
        notice["recipientAudience"].asText() shouldBe "member"
        notice.toString() shouldNotContain "Example Secret Title"
    }

    @Test
    fun `an approval goes to the contacts who may give it for that company, and the answer to the people of the job`() {
        val firm = newFirm()
        val preparer = accountant(firm)
        val reviewer = accountant(firm)
        val client = someone()
        val entity = someone()
        val approver = contact(firm, client, listOf("approve"), listOf(entity))
        contact(firm, client, listOf("approve"), listOf(someone()))
        contact(firm, client, listOf("upload"))
        val job = jobInReview(preparer, reviewer, client, entity)
        told(firm, "job.status_changed") shouldContainExactly listOf(listOf(reviewer.sub), listOf(reviewer.sub))
        move("jobs/${job.id}", reviewer, job.ifMatch(), "client_approval").status shouldBe 200
        val asked = notices(firm, "approval.requested").single()
        asked["recipientIds"].map { it.asText() } shouldContainExactly listOf(approver.sub)
        asked["recipientAudience"].asText() shouldBe "contact"

        val id = asked["refs"]["approvalId"].asText()
        val approval = get("approvals/$id", preparer)
        postAt("approvals/$id/answer", approver, approval.ifMatch(), mapOf("answer" to "approve")).status shouldBe 200
        told(firm, "approval.answered").single() shouldContainExactlyInAnyOrder listOf(preparer.sub, reviewer.sub)
        told(firm, "job.status_changed").size shouldBe 3
    }

    @Test
    fun `a request for documents goes to who may upload, and is told back when it is complete`() {
        val firm = newFirm()
        val me = accountant(firm)
        val client = someone()
        val uploader = contact(firm, client, listOf("upload"))
        contact(firm, client, listOf("pay"))
        val preparer = accountant(firm)
        val job = newJob(me, client, mapOf("preparerId" to preparer.sub))
        val body = mapOf("clientId" to client, "jobId" to job.id, "items" to listOf(mapOf("title" to "Example")))
        val request = create("requests", me, body).also { it.status shouldBe 201 }
        told(firm, "request.sent") shouldContainExactly listOf(listOf(uploader.sub))
        told(firm, "request.completed").shouldBeEmpty()
        val item = request.body!!["data"]["items"][0]["id"].asText()
        postAt("requests/${request.id}/items/$item/received", me, request.ifMatch(), null).status shouldBe 200
        told(firm, "request.completed") shouldContainExactly listOf(listOf(preparer.sub))
    }

    @Test
    fun `an approved week is told to its member and a signed proposal to the client's lead`() {
        val firm = newFirm()
        val me = accountant(firm)
        val partner = partner(firm)
        create("time-entries", me, mapOf("memberId" to me.sub, "date" to "2026-12-08", "minutes" to 30)).status shouldBe 201
        val path = "timesheets/${me.sub}/2026-W50"
        val sent = postAt("$path/submit", me, get(path, me).ifMatch(), null).also { it.status shouldBe 200 }
        postAt("$path/approve", partner, sent.ifMatch(), null).status shouldBe 200
        told(firm, "timesheet.approved") shouldContainExactly listOf(listOf(me.sub))
        told(firm, "timesheet.submitted").shouldBeEmpty()

        val client = UUID.randomUUID()
        val firmId = UUID.fromString(firm)
        val access = ClientAccessChanged(UUID.randomUUID(), TEST_NOW, firmId, null, client, false, emptyList(), leadId = me.sub)
        practice.onClientAccessChanged(
            Event(PracticeEvents.CLIENT_ACCESS_CHANGED, json.writeValueAsBytes(access), access.eventId.toString(), 1),
        )
        val signed = ProposalSigned(UUID.randomUUID(), TEST_NOW, firmId, null, UUID.randomUUID(), client, emptyList())
        val event = Event(PracticeEvents.PROPOSAL_SIGNED, json.writeValueAsBytes(signed), signed.eventId.toString(), 1)
        practice.onProposalSigned(event)
        practice.onProposalSigned(event)
        told(firm, "proposal.signed") shouldContainExactly listOf(listOf(me.sub))
        notices(firm, "proposal.signed").single()["refs"]["proposalId"].asText() shouldBe signed.proposalId.toString()
    }
}
