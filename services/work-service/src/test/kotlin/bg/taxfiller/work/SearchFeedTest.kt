package bg.taxfiller.work

import bg.taxfiller.messaging.SearchEvents
import bg.taxfiller.messaging.WorkEvents
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test

/** The search feed (AX12) of jobs and the meeting event for the planner: ids and codes, a job's title as the only label. */
class SearchFeedTest : WorkTestBase() {
    @Test
    fun `a job is announced to the search on create and rename and forgotten on delete, a meeting is announced without its text`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = someone()
        val job = newJob(partner, client, mapOf("title" to "Example annual return"))
        val upserted = outboxWhere(SearchEvents.DOC_UPSERTED, "docId", job.id).single()
        upserted["docType"].asText() shouldBe "job"
        upserted["label"].asText() shouldBe "Example annual return"
        upserted["clientId"].asText() shouldBe client
        upserted["firmId"].asText() shouldBe firm

        val renamed = patch("jobs/${job.id}", partner, job.ifMatch(), mapOf("title" to "Example VAT return"))
        renamed.status shouldBe 200
        outboxWhere(SearchEvents.DOC_UPSERTED, "docId", job.id).map { it["label"].asText() } shouldContainExactly
            listOf("Example annual return", "Example VAT return")

        val body =
            mapOf(
                "title" to "Example private meeting",
                "clientId" to client,
                "start" to "2026-12-14T09:00:00Z",
                "notes" to "secret note",
            )
        val meeting = create("meetings", partner, body)
        meeting.status shouldBe 201
        val changed = outboxWhere(WorkEvents.MEETING_CHANGED, "meetingId", meeting.id).single()
        changed["clientId"].asText() shouldBe client
        changed["start"].asText() shouldBe "2026-12-14T09:00:00Z"
        changed["deleted"].asBoolean() shouldBe false
        changed.toString().run {
            shouldNotContain("private meeting")
            shouldNotContain("secret note")
        }
        delete("meetings/${meeting.id}", partner, meeting.ifMatch()).status shouldBe 204
        outboxWhere(WorkEvents.MEETING_CHANGED, "meetingId", meeting.id).last()["deleted"].asBoolean() shouldBe true

        delete("jobs/${job.id}", partner, renamed.ifMatch()).status shouldBe 204
        val removed = outboxWhere(SearchEvents.DOC_REMOVED, "docId", job.id).single()
        removed.has("label") shouldBe false
        removed["docType"].asText() shouldBe "job"
    }
}
