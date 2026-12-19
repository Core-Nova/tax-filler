package bg.taxfiller.insights

import bg.taxfiller.common.WeekCapacity
import bg.taxfiller.messaging.MeetingChanged
import bg.taxfiller.messaging.WorkEvents
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.time.Duration
import java.time.Instant
import java.util.UUID

/** `work.meeting.changed.v1` into the member's Today view and the planner, filtered by client access. */
class MeetingsTest : InsightsTestBase() {
    /** A meeting as the event names it: [at] is the event's `occurredAt`, [start] defaults to an hour from the test clock. */
    private data class Spec(
        val meetingId: String = someone(),
        val client: String = someone(),
        val host: String?,
        val start: Instant = TEST_NOW.plus(Duration.ofHours(1)),
        val status: String = "scheduled",
        val deleted: Boolean = false,
        val at: Instant = TEST_NOW,
    )

    private fun changed(
        firm: String,
        spec: Spec,
    ): String {
        val event =
            MeetingChanged(
                UUID.randomUUID(),
                spec.at,
                UUID.fromString(firm),
                null,
                UUID.fromString(spec.meetingId),
                UUID.fromString(spec.client),
                spec.host,
                spec.start,
                spec.start.plus(Duration.ofHours(1)),
                spec.status,
                spec.deleted,
            )
        deliver(WorkEvents.MEETING_CHANGED, event)
        return spec.meetingId
    }

    private fun todays(
        who: Member,
        memberId: String = who.sub,
    ): List<String> = today(who, memberId).body!!["meetings"].map { it["meetingId"].asText() }

    private fun planned(who: Member): List<String> =
        read("planner?week=$today", who).body!!["items"].filter { it["kind"].asText() == "meeting" }.map { it["refId"].asText() }

    @Test
    fun `a meeting shows on Today and in the planner with its times and status, and nothing else`() {
        val firm = newFirm()
        val me = accountant(firm)
        val partner = partner(firm)
        joined(me)
        val id = changed(firm, Spec(host = me.sub))

        val shown = today(me).body!!["meetings"].single()
        shown["meetingId"].asText() shouldBe id
        shown["start"].asText() shouldBe TEST_NOW.plus(Duration.ofHours(1)).toString()
        shown["end"].asText() shouldBe TEST_NOW.plus(Duration.ofHours(2)).toString()
        shown["status"].asText() shouldBe "scheduled"
        shown.fieldNames().asSequence().toSet() shouldBe setOf("meetingId", "clientId", "start", "end", "status")

        val item = read("planner?week=$today", partner).body!!["items"].single()
        item["kind"].asText() shouldBe "meeting"
        item["refId"].asText() shouldBe id
        item["memberId"].asText() shouldBe me.sub
        item["date"].asText() shouldBe today.toString()
        item["state"].asText() shouldBe "scheduled"
        planned(partner) shouldContainExactly listOf(id)
        todays(partner, me.sub) shouldContainExactly listOf(id)
        read("planner?week=$today&member=${someone()}", partner).body!!["items"].toList().shouldBeEmpty()
    }

    @Test
    fun `a newer event updates and moves the meeting, an older one is ignored`() {
        val firm = newFirm()
        val me = accountant(firm)
        val id = someone()
        val later = TEST_NOW.plus(Duration.ofHours(3))
        changed(firm, Spec(meetingId = id, host = me.sub, status = "accepted", at = TEST_NOW.plusSeconds(60)))
        changed(firm, Spec(meetingId = id, host = me.sub, start = later, status = "accepted", at = TEST_NOW.plusSeconds(120)))
        changed(firm, Spec(meetingId = id, host = me.sub, status = "scheduled", at = TEST_NOW.plusSeconds(30)))

        val shown = today(me).body!!["meetings"].single()
        shown["start"].asText() shouldBe later.toString()
        shown["status"].asText() shouldBe "accepted"

        val tomorrow = TEST_NOW.plus(Duration.ofDays(1))
        changed(firm, Spec(meetingId = id, host = me.sub, start = tomorrow, at = TEST_NOW.plusSeconds(180)))
        todays(me).shouldBeEmpty()
    }

    @Test
    fun `a cancelled or deleted meeting disappears and an older event does not bring it back`() {
        val firm = newFirm()
        val me = accountant(firm)
        val partner = partner(firm)
        val cancelled = changed(firm, Spec(host = me.sub))
        val deleted = changed(firm, Spec(host = me.sub))
        todays(me).size shouldBe 2

        changed(firm, Spec(meetingId = cancelled, host = me.sub, status = "cancelled", at = TEST_NOW.plusSeconds(10)))
        todays(me) shouldContainExactly listOf(deleted)
        changed(firm, Spec(meetingId = deleted, host = me.sub, deleted = true, at = TEST_NOW.plusSeconds(10)))
        todays(me).shouldBeEmpty()
        planned(partner).shouldBeEmpty()

        changed(firm, Spec(meetingId = deleted, host = me.sub, at = TEST_NOW.plusSeconds(5)))
        changed(firm, Spec(meetingId = cancelled, host = me.sub, at = TEST_NOW))
        todays(me).shouldBeEmpty()
        planned(partner).shouldBeEmpty()
    }

    @Test
    fun `delivering the same event again changes nothing`() {
        val firm = newFirm()
        val me = accountant(firm)
        val spec = Spec(host = me.sub)
        repeat(3) { changed(firm, spec) }
        todays(me) shouldContainExactly listOf(spec.meetingId)
        planned(partner(firm)) shouldContainExactly listOf(spec.meetingId)
        inFirm(firm) {
            jdbc.sql("select count(*) from meeting_fact").query(Int::class.java).single()
        } shouldBe 1
    }

    @Test
    fun `a meeting of a restricted client is hidden from a member who may not see the client`() {
        val firm = newFirm()
        val me = accountant(firm)
        val partner = partner(firm)
        val client = someone()
        joined(me)
        val id = changed(firm, Spec(host = me.sub, client = client))
        restrict(firm, client, partner.sub)

        todays(me).shouldBeEmpty()
        planned(accountant(firm)).shouldBeEmpty()
        todays(partner, me.sub) shouldContainExactly listOf(id)
        planned(partner) shouldContainExactly listOf(id)
    }

    @Test
    fun `a meeting is the host's, another firm never sees it, and a meeting the planner week does not cover stays out`() {
        val firm = newFirm()
        val me = accountant(firm)
        val other = accountant(firm)
        val id = changed(firm, Spec(host = me.sub))
        val nextWeek = TEST_NOW.plus(Duration.ofDays(WeekCapacity.DAYS_IN_WEEK))
        changed(firm, Spec(host = me.sub, start = nextWeek))

        todays(other).shouldBeEmpty()
        todays(me) shouldContainExactly listOf(id)
        todays(partner(newFirm())).shouldBeEmpty()
        planned(partner(newFirm())).shouldBeEmpty()
        planned(partner(firm)) shouldContainExactly listOf(id)
    }
}
