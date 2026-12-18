package bg.taxfiller.work

import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContain
import io.kotest.matchers.collections.shouldNotContain
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import java.time.DayOfWeek
import java.time.Instant
import java.time.LocalDate
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors

/** AF17, the client's booking link: slots of the client's team, booking as an AF16 meeting, the race, the cancel window, isolation. */
class BookingTest : BookingTestBase() {
    @Test
    fun `a contact sees the free slots of the team, lead first, from the member's own hours in Sofia time`() {
        val firm = newFirm()
        val lead = accountant(firm).also { joined(it) }
        val backup = bookable(firm)
        val bystander = bookable(firm)
        val absentFromTeam = bookable(firm)
        val client = someone()
        val contact = contact(firm, client, listOf("upload"))
        setHours(lead, (1..5).map { mapOf("weekday" to it, "startMinute" to 540, "endMinute" to 720) }).status shouldBe 204
        assign(firm, client, lead, backup, bystander)

        val slots = slotsOf(contact, client)
        slots.map { it["memberId"].asText() }.toSet() shouldBe setOf(lead.sub, backup.sub, bystander.sub)
        slots.map { it["memberId"].asText() } shouldNotContain absentFromTeam.sub
        val leadSlots = slots.filter { it["memberId"].asText() == lead.sub }
        leadSlots.all { it["role"].asText() == "lead" } shouldBe true
        leadSlots.all { local(it).dayOfWeek <= DayOfWeek.FRIDAY && local(it).hour in 9..11 } shouldBe true
        leadSlots.all { Instant.parse(it["end"].asText()) == Instant.parse(it["start"].asText()).plusSeconds(1800) } shouldBe true
        slots.first { it["memberId"].asText() == backup.sub }["role"].asText() shouldBe "backup"
        slots.first { it["memberId"].asText() == bystander.sub }["role"].asText() shouldBe "team"
        val starts = slots.map { Instant.parse(it["start"].asText()) }
        starts shouldBe starts.sorted()
        (starts.first() >= Instant.now().plusSeconds(23 * 3600)) shouldBe true
        (starts.last() <= Instant.now().plusSeconds(29L * 24 * 3600)) shouldBe true
        get("portal/booking/slots?clientId=$client", contact).body!!["timeZone"].asText() shouldBe "Europe/Sofia"
    }

    @Test
    fun `a member who is not active in the firm, has no hours or is not on the team offers nothing`() {
        val firm = newFirm()
        val gone = accountant(firm) // never joined: not an active member
        val noHours = accountant(firm).also { joined(it) }
        val client = someone()
        val contact = contact(firm, client, listOf("sign"))
        setHours(gone).status shouldBe 404
        assign(firm, client, noHours)
        slotsOf(contact, client).shouldBeEmpty()
        val other = someone()
        slotsOf(contact(firm, other, listOf("sign")), other).shouldBeEmpty()
    }

    @Test
    fun `booking makes an AF16 meeting the member organises with the contact as attendee, and the invitation goes to the contact`() {
        val firm = newFirm()
        val lead = bookable(firm)
        val client = someone()
        val contact = contact(firm, client, listOf("approve"))
        assign(firm, client, lead)
        val slot = slotsOf(contact, client).first()

        val made = book(contact, client, slot, "Annual return questions")
        made.status shouldBe 201
        val meetingId = made.body!!["meetingId"].asText()
        made.body!!["status"].asText() shouldBe "booked"
        made.body!!["canChange"].asBoolean() shouldBe true
        made.body!!["start"].asText() shouldBe slot["start"].asText()

        val meeting = get("calendar/meetings/$meetingId", lead).body!!
        meeting["organiserId"].asText() shouldBe lead.sub
        meeting["clientId"].asText() shouldBe client
        meeting["title"].asText() shouldBe "Annual return questions"
        meeting["timeZone"].asText() shouldBe "Europe/Sofia"
        meeting["attendees"].size() shouldBe 1
        meeting["attendees"][0]["accountId"].asText() shouldBe contact.sub
        meeting["attendees"][0]["kind"].asText() shouldBe "contact"
        meeting["attendees"][0]["response"].asText() shouldBe "accepted"
        val sent = invites(meetingId)
        sent.size shouldBe 1
        sent[0]["recipientId"].asText() shouldBe contact.sub
        sent[0]["method"].asText() shouldBe "REQUEST"
        sent[0]["viewLink"].asText() shouldBe "http://localhost:8082/portal"

        slotsOf(contact, client).map { it["start"].asText() to it["memberId"].asText() } shouldNotContain
            (slot["start"].asText() to lead.sub)
        val listed = get("portal/booking/meetings?clientId=$client", contact).body!!["items"]
        listed.size() shouldBe 1
        listed[0]["id"].asText() shouldBe made.id
        get("portal/booking/meetings", lead).status shouldBe 404
    }

    @Test
    fun `a meeting of the member, a buffer and an absence take slots away, a declined invitation gives the time back`() {
        val firm = newFirm()
        val lead = accountant(firm)
        val membership = joined(lead)
        setHours(lead).status shouldBe 204
        partner(firm).setRules(slot = 30, buffer = 0, notice = 24).status shouldBe 204
        val client = someone()
        val contact = contact(firm, client, listOf("pay"))
        assign(firm, client, lead)
        val first = slotsOf(contact, client).first()
        val from = Instant.parse(first["start"].asText())

        val own =
            post("calendar/meetings", lead, meetingBody(from.toString(), from.plusSeconds(1800).toString())).also { it.status shouldBe 201 }
        slotsOf(contact, client).map { it["start"].asText() } shouldNotContain first["start"].asText()
        // the buffer: with 30 minutes the slot after the meeting goes too, and the one before it
        val next = from.plusSeconds(1800).toString()
        slotsOf(contact, client).map { it["start"].asText() } shouldContain next
        partner(firm).setRules(slot = 30, buffer = 30, notice = 24).status shouldBe 204
        slotsOf(contact, client).map { it["start"].asText() } shouldNotContain next
        slotsOf(contact, client).map { it["start"].asText() } shouldNotContain from.minusSeconds(1800).toString()
        partner(firm).setRules(slot = 30, buffer = 0, notice = 24).status shouldBe 204

        // a meeting that someone else organises, where the member declined, does not block
        val colleague = accountant(firm).also { joined(it) }
        val shared =
            post(
                "calendar/meetings",
                colleague,
                meetingBody(
                    from.plusSeconds(3600).toString(),
                    from.plusSeconds(5400).toString(),
                    mapOf(
                        "attendees" to listOf(attendee(lead)),
                    ),
                ),
            ).also { it.status shouldBe 201 }
        val blocked = from.plusSeconds(3600).toString()
        slotsOf(contact, client).map { it["start"].asText() } shouldNotContain blocked
        post("calendar/meetings/${shared.id}/response", lead, mapOf("response" to "declined")).status shouldBe 200
        slotsOf(contact, client).map { it["start"].asText() } shouldContain blocked
        post("calendar/meetings/${own.id}/cancel", lead, emptyMap<String, String>()).status shouldBe 200
        slotsOf(contact, client).map { it["start"].asText() } shouldContain first["start"].asText()

        // an absence takes the whole day
        val day = from.atZone(sofia).toLocalDate()
        away(lead, membership, day, day)
        slotsOf(contact, client).map { local(it).toLocalDate() } shouldNotContain day
        slotsOf(contact, client).map { local(it).toLocalDate() } shouldContain day.plusDays(1)
    }

    @Test
    fun `eight contacts racing for one slot get one booking and seven 409 slot_unavailable`() {
        val firm = newFirm()
        val lead = bookable(firm)
        val client = someone()
        assign(firm, client, lead)
        val contacts = (1..8).map { contact(firm, client, listOf("upload")) }
        val slot = slotsOf(contacts[0], client).first()
        val pool = Executors.newFixedThreadPool(8)
        val gate = CountDownLatch(1)
        val results =
            contacts.map { who ->
                pool.submit<Answer> {
                    gate.await()
                    book(who, client, slot)
                }
            }
        gate.countDown()
        val answers = results.map { it.get() }
        pool.shutdown()
        answers.count { it.status == 201 } shouldBe 1
        answers.filter { it.status != 201 }.all { it.status == 409 && it.code == "slot_unavailable" } shouldBe true
        val taken =
            inFirm(firm) {
                jdbc
                    .sql(
                        "select count(*) from booking where member_sub = ? and status = 'booked'",
                    ).param(lead.sub)
                    .query(Int::class.java)
                    .single()
            }
        taken shouldBe 1
        // the slot is gone for the next contact as well
        book(contacts[1], client, slot).code shouldBe "slot_unavailable"
    }

    @Test
    fun `a slot that is not on offer is refused, whoever asks`() {
        val firm = newFirm()
        val lead = bookable(firm)
        val outsider = bookable(firm)
        val client = someone()
        val contact = contact(firm, client, listOf("upload"))
        assign(firm, client, lead)
        val slot = slotsOf(contact, client).first()
        val off =
            slot.deepCopy<com.fasterxml.jackson.databind.node.ObjectNode>().put(
                "start",
                Instant.parse(slot["start"].asText()).plusSeconds(600).toString(),
            )
        book(contact, client, off).code shouldBe "slot_unavailable"
        val past = slot.deepCopy<com.fasterxml.jackson.databind.node.ObjectNode>().put("start", Instant.now().plusSeconds(3600).toString())
        book(contact, client, past).code shouldBe "slot_unavailable"
        val notTeam = slot.deepCopy<com.fasterxml.jackson.databind.node.ObjectNode>().put("memberId", outsider.sub)
        book(contact, client, notTeam).code shouldBe "slot_unavailable"
        val faraway =
            slot.deepCopy<com.fasterxml.jackson.databind.node.ObjectNode>().put(
                "start",
                Instant.now().plusSeconds(90L * 86400).toString(),
            )
        book(contact, client, faraway).code shouldBe "slot_unavailable"
        book(contact, client, slot).status shouldBe 201
    }

    @Test
    fun `a contact has at most three bookings ahead`() {
        val firm = newFirm()
        val lead = bookable(firm)
        val client = someone()
        val contact = contact(firm, client, listOf("upload"))
        assign(firm, client, lead)
        val slots = slotsOf(contact, client)
        slots.take(3).forEach { book(contact, client, it).status shouldBe 201 }
        book(contact, client, slots[4]).code shouldBe "too_many"
        val id = get("portal/booking/meetings", contact).body!!["items"][0]["id"].asText()
        post("portal/booking/meetings/$id/cancel", contact, emptyMap<String, String>()).status shouldBe 200
        book(contact, client, slots[4]).status shouldBe 201
    }

    @Test
    fun `cancelling frees the slot and cancels the meeting with a CANCEL invitation, cancelling twice changes nothing`() {
        val firm = newFirm()
        val lead = bookable(firm)
        val client = someone()
        val contact = contact(firm, client, listOf("upload"))
        assign(firm, client, lead)
        val slot = slotsOf(contact, client).first()
        val made = book(contact, client, slot)
        val meetingId = made.body!!["meetingId"].asText()

        val cancelled = post("portal/booking/meetings/${made.id}/cancel", contact, emptyMap<String, String>())
        cancelled.status shouldBe 200
        cancelled.body!!["status"].asText() shouldBe "cancelled"
        get("calendar/meetings/$meetingId", lead).body!!["status"].asText() shouldBe "cancelled"
        invites(meetingId).map { it["method"].asText() } shouldBe listOf("REQUEST", "CANCEL")
        invites(meetingId).last()["sequence"].asInt() shouldBe 1
        post("portal/booking/meetings/${made.id}/cancel", contact, emptyMap<String, String>()).status shouldBe 200
        invites(meetingId).size shouldBe 2
        get("portal/booking/meetings", contact).body!!["items"].size() shouldBe 0
        slotsOf(contact, client).map { it["start"].asText() to it["memberId"].asText() } shouldContain (slot["start"].asText() to lead.sub)
        post(
            "portal/booking/meetings/${made.id}/reschedule",
            contact,
            mapOf("memberId" to lead.sub, "start" to slot["start"].asText()),
        ).code shouldBe
            "cancelled"
    }

    @Test
    fun `the cancel window, inside it the contact cannot cancel or move, outside it they can`() {
        val firm = newFirm()
        val boss = partner(firm)
        val lead = bookable(firm)
        val client = someone()
        val contact = contact(firm, client, listOf("upload"))
        assign(firm, client, lead)
        // a week of window and no notice: the next free slot is inside it
        boss.setRules(notice = 0, cancel = 168).status shouldBe 204
        val soon = slotsOf(contact, client).first()
        val booked = book(contact, client, soon)
        booked.status shouldBe 201
        booked.body!!["canChange"].asBoolean() shouldBe false
        post("portal/booking/meetings/${booked.id}/cancel", contact, emptyMap<String, String>()).code shouldBe "too_late"
        val other = slotsOf(contact, client).first { it["start"].asText() != soon["start"].asText() }
        post(
            "portal/booking/meetings/${booked.id}/reschedule",
            contact,
            mapOf("memberId" to lead.sub, "start" to other["start"].asText()),
        ).code shouldBe
            "too_late"
        get("calendar/meetings/${booked.body!!["meetingId"].asText()}", lead).body!!["status"].asText() shouldBe "scheduled"

        // a day of window, two days of notice: every slot is far enough away
        boss.setRules(notice = 48, cancel = 24).status shouldBe 204
        val later = book(contact, client, slotsOf(contact, client).first())
        later.status shouldBe 201
        later.body!!["canChange"].asBoolean() shouldBe true
        (Instant.parse(later.body!!["changeUntil"].asText()) > Instant.now()) shouldBe true
        post("portal/booking/meetings/${later.id}/cancel", contact, emptyMap<String, String>()).status shouldBe 200
    }

    @Test
    fun `moving a booking keeps the meeting, raises its sequence, sends the new time and frees the old slot`() {
        val firm = newFirm()
        val lead = bookable(firm)
        val backup = bookable(firm)
        val client = someone()
        val contact = contact(firm, client, listOf("upload"))
        assign(firm, client, lead, backup)
        val slots = slotsOf(contact, client)
        val old = slots.first { it["memberId"].asText() == lead.sub }
        val made = book(contact, client, old)
        val meetingId = made.body!!["meetingId"].asText()
        val target = slots.last { it["memberId"].asText() == backup.sub }

        val moved =
            post(
                "portal/booking/meetings/${made.id}/reschedule",
                contact,
                mapOf(
                    "memberId" to backup.sub,
                    "start" to target["start"].asText(),
                ),
            )
        moved.status shouldBe 200
        moved.body!!["meetingId"].asText() shouldBe meetingId
        moved.body!!["memberId"].asText() shouldBe backup.sub
        val meeting = get("calendar/meetings/$meetingId", backup).body!!
        meeting["start"].asText() shouldBe target["start"].asText()
        meeting["organiserId"].asText() shouldBe backup.sub
        meeting["sequence"].asInt() shouldBe 1
        meeting["attendees"][0]["response"].asText() shouldBe "accepted"
        invites(meetingId).map { it["sequence"].asInt() } shouldBe listOf(0, 1)
        invites(meetingId).last()["method"].asText() shouldBe "REQUEST"
        slotsOf(contact, client).map { it["start"].asText() to it["memberId"].asText() } shouldContain (old["start"].asText() to lead.sub)
        // the same slot again changes nothing; a taken slot is refused
        post(
            "portal/booking/meetings/${made.id}/reschedule",
            contact,
            mapOf("memberId" to backup.sub, "start" to target["start"].asText()),
        ).status shouldBe
            200
        invites(meetingId).size shouldBe 2
        val rival = contact(firm, client, listOf("upload"))
        val rivalBooking = book(rival, client, slotsOf(rival, client).first { it["memberId"].asText() == lead.sub })
        post(
            "portal/booking/meetings/${made.id}/reschedule",
            contact,
            mapOf(
                "memberId" to lead.sub,
                "start" to rivalBooking.body!!["start"].asText(),
            ),
        ).code shouldBe
            "slot_unavailable"
    }

    @Test
    fun `another contact, another client, another firm and a firm member reach nothing`() {
        val firm = newFirm()
        val lead = bookable(firm)
        val client = someone()
        val contact = contact(firm, client, listOf("upload"))
        assign(firm, client, lead)
        val slot = slotsOf(contact, client).first()
        val made = book(contact, client, slot)

        val otherClient = someone()
        val colleagueOfClient = contact(firm, otherClient, listOf("upload"))
        get("portal/booking/slots?clientId=$client", colleagueOfClient).status shouldBe 404
        book(colleagueOfClient, client, slot).status shouldBe 404
        post("portal/booking/meetings/${made.id}/cancel", colleagueOfClient, emptyMap<String, String>()).status shouldBe 404
        post(
            "portal/booking/meetings/${made.id}/reschedule",
            colleagueOfClient,
            mapOf(
                "memberId" to lead.sub,
                "start" to slot["start"].asText(),
            ),
        ).status shouldBe
            404
        val foreignFirm = newFirm()
        val foreigner = contact(foreignFirm, client, listOf("upload"))
        slotsOf(foreigner, client).shouldBeEmpty() // its own firm has no team for that client
        post("portal/booking/meetings/${made.id}/cancel", foreigner, emptyMap<String, String>()).status shouldBe 404
        get("portal/booking/slots?clientId=$client", lead).status shouldBe 404
        post("portal/booking/meetings/${made.id}/cancel", lead, emptyMap<String, String>()).status shouldBe 404
        get("portal/booking/meetings?clientId=$client", colleagueOfClient).status shouldBe 404
        get("calendar/meetings/${made.body!!["meetingId"].asText()}", contact).status shouldBe 404
    }

    @Test
    fun `the booking leaves no title or topic in an event or notice other than the invitation, and no name anywhere`() {
        val firm = newFirm()
        val lead = bookable(firm)
        val client = someone()
        val contact = contact(firm, client, listOf("upload"))
        assign(firm, client, lead)
        val made = book(contact, client, slotsOf(contact, client).first(), "Sealed topic words")
        val meetingId = made.body!!["meetingId"].asText()
        val payloads =
            jdbc
                .sql(
                    "select subject || ' ' || payload::text from outbox_event where payload::text like ?",
                ).param("%$meetingId%")
                .query(String::class.java)
                .list()
        payloads.filter { !it.startsWith("notify.calendar_invite.requested") }.forEach { it shouldNotContain "Sealed topic words" }
        book(contact, client, slotsOf(contact, client).last(), "x".repeat(81)).status shouldBe 400
        book(contact, client, slotsOf(contact, client).last()).also { it.status shouldBe 201 }
        val plain = get("portal/booking/meetings", contact).body!!["items"][1]["meetingId"].asText()
        inFirm(
            firm,
        ) {
            jdbc
                .sql("select title from calendar_meeting where id = ?::uuid")
                .param(plain)
                .query(String::class.java)
                .single()
        } shouldBe
            "Среща с клиент"
    }

    @Test
    fun `a client team that practice announces again replaces the old one, and an emptied assignment offers nothing`() {
        val firm = newFirm()
        val first = bookable(firm)
        val second = bookable(firm)
        val client = someone()
        val contact = contact(firm, client, listOf("upload"))
        assign(firm, client, first)
        slotsOf(contact, client).map { it["memberId"].asText() }.toSet() shouldBe setOf(first.sub)
        assign(firm, client, second)
        slotsOf(contact, client).map { it["memberId"].asText() }.toSet() shouldBe setOf(second.sub)
        assign(firm, client, null)
        slotsOf(contact, client).shouldBeEmpty()
    }

    @Test
    fun `a range narrows the offer to the days asked for`() {
        val firm = newFirm()
        val lead = bookable(firm)
        val client = someone()
        val contact = contact(firm, client, listOf("upload"))
        assign(firm, client, lead)
        val day = LocalDate.now(sofia).plusDays(10)
        val one = slotsOf(contact, client, "&from=$day&to=$day")
        one.isEmpty() shouldBe false
        one.all { local(it).toLocalDate() == day } shouldBe true
        get("portal/booking/slots?clientId=$client&from=nope", contact).status shouldBe 400
        get("portal/booking/slots", contact).status shouldBe 400
    }
}
