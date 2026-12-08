package bg.taxfiller.work

import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test

/** Meetings and booking slots: the record pattern, booking and freeing slots, moves and access. */
class MeetingTest : WorkTestBase() {
    private fun meetingBody(
        clientId: String,
        extra: Map<String, Any?> = emptyMap(),
    ): Map<String, Any?> =
        mapOf("title" to "Example year-end meeting", "clientId" to clientId, "start" to "2026-12-14T09:00:00Z", "place" to "office") + extra

    private fun slotBody(
        memberId: String,
        start: String = "2026-12-15T10:00:00Z",
    ): Map<String, Any?> = mapOf("memberId" to memberId, "start" to start, "end" to start.replace("T10", "T11"), "place" to "video")

    @Test
    fun `slots are one per member and start, and a meeting books one and frees it when cancelled`() {
        val firm = newFirm()
        val reception = member(firm, "reception")
        val host = accountant(firm)
        val key = someone()
        val slot = create("slots", reception, slotBody(host.sub), key)
        slot.status shouldBe 201
        slot.body!!["status"]["key"].asText() shouldBe "free"
        slot.body!!["actions"].map { it["key"].asText() } shouldContainExactly listOf("delete")
        create("slots", reception, slotBody(host.sub), key).id shouldBe slot.id
        create("slots", reception, slotBody(host.sub)).code shouldBe "duplicate"
        create("slots", reception, slotBody(host.sub, "2026-12-16T10:00:00Z") + ("end" to "2026-12-16T09:00:00Z"))
            .body!!["errors"][0]["code"]
            .asText() shouldBe "before_start"
        get("slots?assignee=${host.sub}&from=2026-12-15&to=2026-12-15", reception).body!!["items"].size() shouldBe 1
        get("slots?assignee=${host.sub}&from=2026-12-16", reception).body!!["items"].size() shouldBe 0

        val client = someone()
        var meeting = create("meetings", reception, meetingBody(client, mapOf("slotId" to slot.id)))
        meeting.status shouldBe 201
        meeting.body!!["data"]["hostId"].asText() shouldBe host.sub
        var booked = get("slots/${slot.id}", reception)
        booked.body!!["status"]["key"].asText() shouldBe "booked"
        booked.body!!["data"]["meetingId"].asText() shouldBe meeting.id
        create("meetings", reception, meetingBody(client, mapOf("slotId" to slot.id))).body!!["errors"][0]["code"].asText() shouldBe
            "not_free"
        delete("slots/${slot.id}", reception, booked.ifMatch()).body!!["reason"].asText() shouldBe "booked"

        meeting = move("meetings/${meeting.id}", reception, meeting.ifMatch(), "cancelled").also { it.status shouldBe 200 }
        meeting.body!!["data"].has("slotId") shouldBe false
        booked = get("slots/${slot.id}", reception)
        booked.body!!["status"]["key"].asText() shouldBe "free"
        historyMoves("meetings/${meeting.id}", reception) shouldContainExactly listOf("cancelled", "-")
        meeting = move("meetings/${meeting.id}", reception, meeting.ifMatch(), "scheduled").also { it.status shouldBe 200 }
        delete("slots/${slot.id}", reception, booked.ifMatch()).status shouldBe 204
    }

    @Test
    fun `a meeting is accepted and held with its notes, and deleting it frees its slot`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        val client = someone()
        val slot = create("slots", accountant, slotBody(accountant.sub))
        var meeting = create("meetings", accountant, meetingBody(client, mapOf("slotId" to slot.id, "end" to "2026-12-14T08:00:00Z")))
        meeting.body!!["errors"][0]["code"].asText() shouldBe "before_start"
        meeting = create("meetings", accountant, meetingBody(client, mapOf("slotId" to slot.id)))
        move("meetings/${meeting.id}", accountant, meeting.ifMatch(), "done").code shouldBe "transition_not_allowed"
        meeting = move("meetings/${meeting.id}", accountant, meeting.ifMatch(), "accepted")
        meeting = move("meetings/${meeting.id}", accountant, meeting.ifMatch(), "done", mapOf("notes" to "Example notes"))
        meeting.body!!["data"]["notes"].asText() shouldBe "Example notes"
        get("meetings/${meeting.id}/history", accountant).body!!["items"].forEach { it.has("note") shouldBe false }
        get("meetings?client=$client&from=2026-12-14&to=2026-12-14&status=done", accountant).body!!["items"].size() shouldBe 1
        get("meetings?assignee=${accountant.sub}&sort=start", accountant).body!!["items"].size() shouldBe 1
        get("slots/${slot.id}", accountant).body!!["status"]["key"].asText() shouldBe "booked"
        delete("meetings/${meeting.id}", accountant, meeting.ifMatch()).status shouldBe 204
        get("slots/${slot.id}", accountant).body!!["status"]["key"].asText() shouldBe "free"
    }

    @Test
    fun `another firm's and a restricted client's meetings are 404, and read-only members may not book`() {
        val firm = newFirm()
        val partner = partner(firm)
        val meeting = create("meetings", partner, meetingBody(someone()))
        get("meetings/${meeting.id}", partner(newFirm())).status shouldBe 404
        val slot = create("slots", partner, slotBody(partner.sub))
        get("slots/${slot.id}", partner(newFirm())).status shouldBe 404
        val readOnly = member(firm, "read-only")
        get("meetings/${meeting.id}", readOnly).status shouldBe 200
        create("meetings", readOnly, meetingBody(someone())).status shouldBe 403
        create("slots", readOnly, slotBody(readOnly.sub, "2026-12-17T10:00:00Z")).status shouldBe 403
        patch("meetings/${meeting.id}", readOnly, meeting.ifMatch(), mapOf("place" to "video")).status shouldBe 403

        val restricted = someone()
        val assigned = accountant(firm)
        val hidden = create("meetings", assigned, meetingBody(restricted))
        restrict(firm, restricted, assigned.sub)
        get("meetings/${hidden.id}", accountant(firm)).status shouldBe 404
        get("meetings?client=$restricted", accountant(firm)).body!!["items"].size() shouldBe 0
        patch("meetings/${hidden.id}", assigned, hidden.ifMatch(), mapOf("place" to "phone")).status shouldBe 200
    }
}
