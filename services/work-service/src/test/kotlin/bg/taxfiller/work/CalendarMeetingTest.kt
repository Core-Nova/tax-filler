package bg.taxfiller.work

import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.collections.shouldContainExactlyInAnyOrder
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test

/** AF16: calendar meetings: CRUD, who may change them, validation, invitations with a rising sequence, cancellation. */
class CalendarMeetingTest : CalendarTestBase() {
    private fun refused(
        organiser: Member,
        extra: Map<String, Any?>,
    ): Pair<String, String> =
        post("calendar/meetings", organiser, meetingBody(extra = extra)).body!!["errors"][0].let {
            it["field"].asText() to
                it["code"].asText()
        }

    @Test
    fun `a member books a meeting with a colleague and a client contact, and the invitations name ids, not addresses`() {
        val firm = newFirm()
        val organiser = accountant(firm)
        val colleague = accountant(firm).also { joined(it) }
        val client = someone()
        val contact = contact(firm, client, listOf("upload"))
        val body =
            meetingBody(
                extra =
                    mapOf(
                        "clientId" to client,
                        "location" to "Office 4",
                        "videoUrl" to "https://meet.example.test/room/1",
                        "reminders" to listOf(60, 15, 15),
                        "attendees" to listOf(attendee(colleague), attendee(contact, "contact"), attendee(organiser)),
                    ),
            )
        val made = post("calendar/meetings", organiser, body)
        made.status shouldBe 201
        val meeting = made.body!!
        meeting["status"].asText() shouldBe "scheduled"
        meeting["sequence"].asInt() shouldBe 0
        meeting["timeZone"].asText() shouldBe "Europe/Sofia"
        meeting["organiserId"].asText() shouldBe organiser.sub
        meeting["reminders"].map { it.asInt() } shouldContainExactly listOf(15, 60)
        meeting["myResponse"].asText() shouldBe "accepted"
        meeting["attendees"].map { it["accountId"].asText() } shouldContainExactlyInAnyOrder listOf(colleague.sub, contact.sub)
        meeting["attendees"].all { it["response"].asText() == "needs_action" } shouldBe true

        val id = meeting["id"].asText()
        val sent = invites(id)
        sent.map { it["recipientId"].asText() } shouldContainExactlyInAnyOrder listOf(colleague.sub, contact.sub)
        sent.forEach {
            it["method"].asText() shouldBe "REQUEST"
            it["sequence"].asInt() shouldBe 0
            it.has("email") shouldBe false
            it["acceptLink"].asText().startsWith("http://localhost:8082/calendar/respond?token=") shouldBe true
            it["messageId"].asText().length shouldBe 35
        }
        sent.first { it["recipientId"].asText() == contact.sub }["viewLink"].asText() shouldBe "http://localhost:8082/portal"
        sent.first { it["recipientId"].asText() == colleague.sub }["viewLink"].asText() shouldBe "http://localhost:8082/firm/calendar"
        get("calendar/meetings/$id", colleague).body!!["myResponse"].asText() shouldBe "needs_action"
        get("calendar/meetings/$id", colleague).body!!["title"].asText() shouldBe "Planning with the team"
    }

    @Test
    fun `no event or notice carries the title, only the invitation command that must`() {
        val firm = newFirm()
        val organiser = accountant(firm)
        val colleague = accountant(firm).also { joined(it) }
        val id =
            post(
                "calendar/meetings",
                organiser,
                meetingBody(
                    extra =
                        mapOf(
                            "title" to "Sealed title example",
                            "reminders" to listOf(0),
                            "attendees" to listOf(attendee(colleague)),
                        ),
                ),
            ).body!!["id"].asText()
        val subjects =
            jdbc
                .sql("select subject, payload::text from outbox_event where payload::text like ?")
                .param("%$id%")
                .query { rs, _ -> rs.getString(1) to rs.getString(2) }
                .list()
        subjects.map { it.first }.distinct() shouldContainExactly listOf("notify.calendar_invite.requested")
        subjects.filter { it.first != "notify.calendar_invite.requested" }.forEach { it.second shouldNotContain "Sealed title" }
        // history of the record pattern is not used: nothing named after the title was written to a work event
        jdbc
            .sql("select count(*) from outbox_event where subject like 'work.%' and payload::text like '%Sealed title%'")
            .query(Int::class.java)
            .single() shouldBe 0
    }

    @Test
    fun `fields are checked, the link must be https, attendees must be members or contacts of the client`() {
        val firm = newFirm()
        val organiser = accountant(firm)
        val stranger = accountant(firm)
        val client = someone()
        val contact = contact(firm, client, listOf("pay"))
        refused(organiser, mapOf("videoUrl" to "http://meet.example.test/x")) shouldBe ("videoUrl" to "invalid")
        refused(organiser, mapOf("videoUrl" to "javascript:alert(1)")) shouldBe ("videoUrl" to "invalid")
        refused(organiser, mapOf("videoUrl" to "https://user:pw@meet.example.test/x")) shouldBe ("videoUrl" to "invalid")
        refused(organiser, mapOf("videoUrl" to "https://meet.example.test/a b")) shouldBe ("videoUrl" to "invalid")
        refused(organiser, mapOf("timeZone" to "Nowhere/Land")) shouldBe ("timeZone" to "invalid")
        refused(organiser, mapOf("end" to "2027-01-12T07:00:00Z")) shouldBe ("end" to "before_start")
        refused(organiser, mapOf("end" to "2027-02-12T09:00:00Z")) shouldBe ("end" to "too_long")
        refused(organiser, mapOf("reminders" to listOf(1, 2, 3, 4, 5, 6))) shouldBe ("reminders" to "too_many")
        refused(organiser, mapOf("reminders" to listOf(-5))) shouldBe ("reminders" to "out_of_range")
        refused(organiser, mapOf("attendees" to listOf(attendee(stranger)))) shouldBe ("attendees" to "not_member")
        refused(organiser, mapOf("attendees" to listOf(attendee(contact, "contact")))) shouldBe ("attendees" to "client_required")
        refused(organiser, mapOf("clientId" to client, "attendees" to listOf(attendee(stranger, "contact")))) shouldBe
            ("attendees" to "not_contact")
        refused(organiser, mapOf("attendees" to listOf(mapOf("accountId" to stranger.sub, "kind" to "robot")))) shouldBe
            ("attendees" to "invalid_kind")
        post("calendar/meetings", organiser, meetingBody() - "title").status shouldBe 400
        post("calendar/meetings", organiser, meetingBody(extra = mapOf("title" to " "))).status shouldBe 400
        post("calendar/meetings", member(firm, "read-only"), meetingBody()).status shouldBe 403
        post("calendar/meetings", organiser, meetingBody(extra = mapOf("timeZone" to "Europe/London"))).body!!["timeZone"].asText() shouldBe
            "Europe/London"
    }

    @Test
    fun `a change to the time or place raises the sequence and invites again, taking someone off cancels for them`() {
        val firm = newFirm()
        val organiser = accountant(firm)
        val first = accountant(firm).also { joined(it) }
        val second = accountant(firm).also { joined(it) }
        val third = accountant(firm).also { joined(it) }
        val made =
            post("calendar/meetings", organiser, meetingBody(extra = mapOf("attendees" to listOf(attendee(first), attendee(second)))))
        val id = made.body!!["id"].asText()
        // the first accepts through their own answer
        post("calendar/meetings/$id/response", first, mapOf("response" to "accepted")).body!!["myResponse"].asText() shouldBe "accepted"

        // a reminder change alone is no change to the invitation
        var body = meetingBody(extra = mapOf("reminders" to listOf(30), "attendees" to listOf(attendee(first), attendee(second))))
        var changed = put("calendar/meetings/$id", organiser, null, body).body!!
        changed["sequence"].asInt() shouldBe 0
        changed["version"].asInt() shouldBe 2
        invites(id).size shouldBe 2

        // a new place: everyone gets sequence 1, the answers stay
        body = meetingBody(extra = mapOf("location" to "Room 7", "attendees" to listOf(attendee(first), attendee(second))))
        changed = put("calendar/meetings/$id", organiser, null, body).body!!
        changed["sequence"].asInt() shouldBe 1
        changed["attendees"].first { it["accountId"].asText() == first.sub }["response"].asText() shouldBe "accepted"
        invites(id).filter { it["sequence"].asInt() == 1 }.map { it["recipientId"].asText() } shouldContainExactlyInAnyOrder
            listOf(first.sub, second.sub)

        // a new time: sequence 2 and everyone is asked again
        body =
            meetingBody(
                start = "2027-01-13T08:00:00Z",
                end = "2027-01-13T09:00:00Z",
                extra =
                    mapOf(
                        "location" to "Room 7",
                        "attendees" to listOf(attendee(first), attendee(second)),
                    ),
            )
        changed = put("calendar/meetings/$id", organiser, null, body).body!!
        changed["sequence"].asInt() shouldBe 2
        changed["attendees"].all { it["response"].asText() == "needs_action" } shouldBe true

        // second is replaced by third: the new one is invited at the current sequence, the one taken off gets a cancellation,
        // the one who stays is not written to again (their answer links stay good)
        val before = invites(id).size
        body =
            meetingBody(
                start = "2027-01-13T08:00:00Z",
                end = "2027-01-13T09:00:00Z",
                extra =
                    mapOf(
                        "location" to "Room 7",
                        "attendees" to listOf(attendee(first), attendee(third)),
                    ),
            )
        changed = put("calendar/meetings/$id", organiser, null, body).body!!
        changed["sequence"].asInt() shouldBe 2
        val latest = invites(id).drop(before)
        latest.map { it["recipientId"].asText() to it["method"].asText() } shouldContainExactlyInAnyOrder
            listOf(third.sub to "REQUEST", second.sub to "CANCEL")
        latest.first { it["method"].asText() == "CANCEL" }["acceptLink"].isNull shouldBe true
        get("calendar/meetings/$id", second).status shouldBe 200
        post("calendar/meetings/$id/response", second, mapOf("response" to "accepted")).status shouldBe 404
    }

    @Test
    fun `only the organiser or a partner changes or cancels, a cancelled meeting stays and cannot be edited`() {
        val firm = newFirm()
        val organiser = accountant(firm)
        val colleague = accountant(firm).also { joined(it) }
        val partner = partner(firm)
        val id =
            post(
                "calendar/meetings",
                organiser,
                meetingBody(extra = mapOf("attendees" to listOf(attendee(colleague)))),
            ).body!!["id"].asText()
        put("calendar/meetings/$id", colleague, null, meetingBody()).status shouldBe 403
        post("calendar/meetings/$id/cancel", colleague, emptyMap<String, Any>()).code shouldBe "not_organiser"
        put("calendar/meetings/$id", partner, null, meetingBody(extra = mapOf("attendees" to listOf(attendee(colleague))))).status shouldBe
            200

        val cancelled = post("calendar/meetings/$id/cancel", organiser, emptyMap<String, Any>())
        cancelled.status shouldBe 200
        cancelled.body!!["status"].asText() shouldBe "cancelled"
        val sequence = cancelled.body!!["sequence"].asInt()
        invites(
            id,
        ).filter { it["method"].asText() == "CANCEL" }.map { it["recipientId"].asText() to it["sequence"].asInt() } shouldContainExactly
            listOf(colleague.sub to sequence)
        // cancelling again changes and sends nothing more
        post("calendar/meetings/$id/cancel", organiser, emptyMap<String, Any>()).body!!["sequence"].asInt() shouldBe sequence
        invites(id).count { it["method"].asText() == "CANCEL" } shouldBe 1
        put("calendar/meetings/$id", organiser, null, meetingBody()).code shouldBe "cancelled"
        post("calendar/meetings/$id/response", colleague, mapOf("response" to "accepted")).code shouldBe "cancelled"
        get("calendar/meetings/$id", colleague).body!!["status"].asText() shouldBe "cancelled"
    }

    @Test
    fun `an invited member answers for themselves, only accepted declined or tentative, and a meeting of another firm is 404`() {
        val firm = newFirm()
        val organiser = accountant(firm)
        val colleague = accountant(firm).also { joined(it) }
        val id =
            post(
                "calendar/meetings",
                organiser,
                meetingBody(extra = mapOf("attendees" to listOf(attendee(colleague)))),
            ).body!!["id"].asText()
        post("calendar/meetings/$id/response", colleague, mapOf("response" to "needs_action")).status shouldBe 400
        post("calendar/meetings/$id/response", colleague, mapOf("response" to "maybe")).status shouldBe 400
        post("calendar/meetings/$id/response", colleague, mapOf("response" to "tentative")).body!!["myResponse"].asText() shouldBe
            "tentative"
        post("calendar/meetings/$id/response", colleague, mapOf("response" to "declined")).body!!["myResponse"].asText() shouldBe "declined"
        get("calendar/meetings/$id", organiser).body!!["attendees"][0]["response"].asText() shouldBe "declined"
        // the organiser is not an attendee; an outsider of the firm sees nothing
        post("calendar/meetings/$id/response", organiser, mapOf("response" to "accepted")).status shouldBe 404
        val other = accountant(newFirm())
        get("calendar/meetings/$id", other).status shouldBe 404
        put("calendar/meetings/$id", other, null, meetingBody()).status shouldBe 404
        post("calendar/meetings/$id/cancel", other, emptyMap<String, Any>()).status shouldBe 404
    }

    @Test
    fun `a restricted client's meeting is hidden from members who are not assigned`() {
        val firm = newFirm()
        val organiser = accountant(firm)
        val assigned = accountant(firm).also { joined(it) }
        val outsider = accountant(firm)
        val client = someone()
        restrict(firm, client, organiser.sub, assigned.sub)
        val id = post("calendar/meetings", organiser, meetingBody(extra = mapOf("clientId" to client))).body!!["id"].asText()
        get("calendar/meetings/$id", outsider).status shouldBe 404
        get("calendar/meetings/$id", assigned).status shouldBe 200
        get("calendar/meetings/$id", partner(firm)).status shouldBe 200
        post("calendar/meetings", outsider, meetingBody(extra = mapOf("clientId" to client))).status shouldBe 400
    }
}
