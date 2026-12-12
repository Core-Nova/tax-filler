package bg.taxfiller.work

import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.FirmEvents
import bg.taxfiller.messaging.MemberAbsenceSet
import bg.taxfiller.messaging.MemberJoined
import bg.taxfiller.work.event.MemberEventsListener
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** Capacity per member and week: working hours less identity's absences, against the open budget of due jobs. */
class CapacityTest : WorkTestBase() {
    @Autowired lateinit var members: MemberEventsListener

    private fun event(
        subject: String,
        payload: Any,
        id: UUID,
    ) = Event(subject, json.writeValueAsBytes(payload), id.toString(), 1)

    @Test
    fun `capacity counts absences from identity and the budget left on jobs due that week`() {
        val firm = newFirm()
        val firmId = UUID.fromString(firm)
        val partner = partner(firm)
        val accountant = accountant(firm)
        val membership = UUID.randomUUID()
        val joined =
            MemberJoined(
                UUID.randomUUID(),
                Instant.now(),
                firmId,
                UUID.fromString(partner.sub),
                membership,
                UUID.fromString(accountant.sub),
                listOf("accountant"),
            )
        members.onJoined(event(FirmEvents.MEMBER_JOINED, joined, joined.eventId))
        val away =
            MemberAbsenceSet(
                UUID.randomUUID(),
                Instant.now(),
                firmId,
                UUID.fromString(accountant.sub),
                membership,
                UUID.randomUUID(),
                LocalDate.parse("2026-12-10"),
                LocalDate.parse("2026-12-14"),
                null,
            )
        members.onAbsenceSet(event(FirmEvents.ABSENCE_SET, away, away.eventId))
        members.onAbsenceSet(event(FirmEvents.ABSENCE_SET, away, away.eventId))

        val job = newJob(partner, extra = mapOf("preparerId" to accountant.sub, "budgetHours" to 6, "due" to "2026-12-11"))
        newJob(partner, extra = mapOf("preparerId" to accountant.sub, "budgetHours" to 3, "due" to "2026-12-30"))
        create("time-entries", accountant, mapOf("memberId" to accountant.sub, "jobId" to job.id, "date" to "2026-12-07", "minutes" to 120))
            .status shouldBe 201

        val report = get("capacity?from=2026-12-07&to=2026-12-14&member=${accountant.sub}", member(firm, "read-only"))
        report.status shouldBe 200
        val rows = report.body!!["rows"]
        rows.size() shouldBe 2
        rows[0]["week"].asText() shouldBe "2026-W50"
        rows[0]["absenceHours"].asDouble() shouldBe 16.0
        rows[0]["capacityHours"].asDouble() shouldBe 24.0
        rows[0]["plannedHours"].asDouble() shouldBe 4.0
        rows[1]["week"].asText() shouldBe "2026-W51"
        rows[1]["absenceHours"].asDouble() shouldBe 8.0
        rows[1]["plannedHours"].asDouble() shouldBe 0.0

        val everyone = get("capacity?from=2026-12-07&to=2026-12-13", partner).body!!["rows"]
        everyone.map { it["memberId"].asText() }.toSet() shouldBe setOf(accountant.sub)
        get("capacity?from=2026-12-07&to=2026-12-13", partner(newFirm())).body!!["rows"].size() shouldBe 0
    }

    @Test
    fun `a removed absence gives the hours back, and a repeat or a late announcement does not take them again`() {
        val firm = newFirm()
        val partner = partner(firm)
        val membership = joined(partner)
        val day = LocalDate.parse("2026-12-10")
        val gone = away(partner, membership, day, day)
        away(partner, membership, day.plusDays(1), day.plusDays(1))
        absenceHours(partner) shouldBe 16.0

        back(gone, UUID.fromString(newFirm()))
        absenceHours(partner) shouldBe 16.0
        back(gone)
        back(gone)
        announce(gone)
        absenceHours(partner) shouldBe 8.0
        val early = gone.copy(eventId = UUID.randomUUID(), absenceId = UUID.randomUUID())
        back(early)
        announce(early)
        absenceHours(partner) shouldBe 8.0
    }

    private fun absenceHours(who: Member): Double =
        get("capacity?from=2026-12-07&to=2026-12-13&member=${who.sub}", who).body!!["rows"][0]["absenceHours"].asDouble()

    @Test
    fun `capacity needs report read and a sane range`() {
        val firm = newFirm()
        get("capacity?from=2026-12-07&to=2026-12-13", member(firm, "assistant")).status shouldBe 403
        val partner = partner(firm)
        get("capacity?from=2026-12-14&to=2026-12-07", partner).body!!["errors"][0]["code"].asText() shouldBe "before_start"
        get("capacity?from=2026-01-01&to=2026-12-31", partner).body!!["errors"][0]["code"].asText() shouldBe "too_long"
        get("capacity?to=2026-12-31", partner).body!!["errors"][0]["field"].asText() shouldBe "from"
    }
}
