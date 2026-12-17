package bg.taxfiller.work

import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.FirmEvents
import bg.taxfiller.messaging.MemberDeactivated
import io.kotest.matchers.collections.shouldContain
import io.kotest.matchers.collections.shouldNotContain
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.time.Instant
import java.util.UUID

/** A firm with one active member: nobody else can review, so they approve their own work and the history says so. */
class SoleMemberTest : WorkTestBase() {
    private fun left(
        who: Member,
        membership: UUID,
    ) {
        val firm = UUID.fromString(who.firm)
        val event =
            MemberDeactivated(UUID.randomUUID(), Instant.now(), firm, UUID.randomUUID(), membership, UUID.fromString(who.sub), null)
        memberEvents.onDeactivated(Event(FirmEvents.MEMBER_DEACTIVATED, json.writeValueAsBytes(event), event.eventId.toString(), 1))
    }

    private fun ownJobInReview(who: Member): Answer {
        val job = newJob(who, extra = mapOf("preparerId" to who.sub))
        val started = move("jobs/${job.id}", who, job.ifMatch(), "in_progress")
        return move("jobs/${job.id}", who, started.ifMatch(), "review").also { it.status shouldBe 200 }
    }

    private fun lastNote(
        path: String,
        who: Member,
    ): String? =
        get("$path/history", who)
            .body!!["items"][0]
            .path("note")
            .asText(null)

    private fun actionsOf(record: Answer): List<String> = record.body!!["actions"].map { it["key"].asText() }

    @Test
    fun `the only member approves their own job, and the history says there was no second reviewer`() {
        val alone = partner(newFirm())
        joined(alone)
        val job = ownJobInReview(alone)
        actionsOf(job) shouldContain "approve"
        move("jobs/${job.id}", alone, job.ifMatch(), "ready_to_file", mapOf("comment" to "Looks fine")).status shouldBe 200
        lastNote("jobs/${job.id}", alone) shouldBe "no_second_reviewer"
    }

    @Test
    fun `the only member asks the client to approve their own job, with the same note`() {
        val alone = partner(newFirm())
        joined(alone)
        val job = ownJobInReview(alone)
        move("jobs/${job.id}", alone, job.ifMatch(), "client_approval").status shouldBe 200
        lastNote("jobs/${job.id}", alone) shouldBe "no_second_reviewer"
    }

    @Test
    fun `the only member approves their own NRA letter, with the same note`() {
        val alone = partner(newFirm())
        joined(alone)
        val body = mapOf("title" to "Example", "clientId" to someone(), "entityId" to someone(), "due" to "2026-12-16")
        var letter = create("nra-letters", alone, body)
        letter = move("nra-letters/${letter.id}", alone, letter.ifMatch(), "drafting")
        letter = move("nra-letters/${letter.id}", alone, letter.ifMatch(), "approval")
        move("nra-letters/${letter.id}", alone, letter.ifMatch(), "filed").status shouldBe 200
        lastNote("nra-letters/${letter.id}", alone) shouldBe "no_second_reviewer"
    }

    @Test
    fun `a second active member ends the exception, and it returns when they leave`() {
        val firm = newFirm()
        val first = partner(firm)
        val second = member(firm, "assistant")
        joined(first)
        val membership = joined(second)
        val job = ownJobInReview(first)
        actionsOf(job) shouldNotContain "approve"
        move("jobs/${job.id}", first, job.ifMatch(), "ready_to_file").code shouldBe "reviewer_must_differ"
        left(second, membership)
        move("jobs/${job.id}", first, job.ifMatch(), "ready_to_file").status shouldBe 200
    }

    @Test
    fun `a member is not alone when another one is the only member known`() {
        val firm = newFirm()
        joined(partner(firm))
        val unknown = accountant(firm)
        val job = ownJobInReview(unknown)
        move("jobs/${job.id}", unknown, job.ifMatch(), "ready_to_file").code shouldBe "reviewer_must_differ"
    }

    @Test
    fun `an approval by someone else carries no such note`() {
        val firm = newFirm()
        val reviewer = partner(firm)
        joined(reviewer)
        val job = ownJobInReview(accountant(firm))
        move("jobs/${job.id}", reviewer, job.ifMatch(), "ready_to_file").status shouldBe 200
        lastNote("jobs/${job.id}", reviewer) shouldBe null
    }
}
