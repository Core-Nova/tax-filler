package bg.taxfiller.work

import bg.taxfiller.messaging.ClientAccessChanged
import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.PracticeEvents
import com.fasterxml.jackson.databind.JsonNode
import org.springframework.boot.test.context.SpringBootTest
import java.time.Instant
import java.time.ZoneId
import java.util.UUID

const val BOOKING_ON =
    "taxfiller.work.flags.enabled=firm.work,firm.calendar,firm.booking,firm.deadline_generation,firm.templates,firm.absence_cover,firm.reports"

/** The booking tests' application: `firm.booking` and `firm.calendar` on, sweeps off. Synthetic ids only. */
@SpringBootTest(properties = [CONSUMERS_OFF, RELAY_OFF, BOOKING_ON, SWEEP_OFF, CALENDAR_KEYS, CALENDAR_WEB])
abstract class BookingTestBase : WorkTestBase() {
    protected val sofia: ZoneId = ZoneId.of("Europe/Sofia")

    /** A working week: every day 08:00 to 18:00 Sofia time, so a slot always exists whatever day the test runs. */
    protected val everyDay = (1..7).map { mapOf("weekday" to it, "startMinute" to 480, "endMinute" to 1080) }

    /** practice-service announces the team of [clientId]. */
    protected fun assign(
        firm: String,
        clientId: String,
        lead: Member?,
        backup: Member? = null,
        vararg others: Member,
    ) {
        val members = (listOfNotNull(lead, backup) + others).map { it.sub }
        val event =
            ClientAccessChanged(
                UUID.randomUUID(),
                Instant.now(),
                UUID.fromString(firm),
                null,
                UUID.fromString(clientId),
                false,
                members,
                lead?.sub,
                backup?.sub,
            )
        practice.onClientAccessChanged(
            Event(PracticeEvents.CLIENT_ACCESS_CHANGED, json.writeValueAsBytes(event), event.eventId.toString(), 1),
        )
    }

    protected fun setHours(
        who: Member,
        intervals: List<Map<String, Int>> = everyDay,
        by: Member = who,
    ): Answer = put("booking/hours/${who.sub}", by, null, mapOf("intervals" to intervals))

    /** An active member with hours every day. */
    protected fun bookable(firm: String): Member = accountant(firm).also { joined(it) }.also { setHours(it).status }

    protected fun Member.setRules(
        slot: Int = 30,
        buffer: Int = 0,
        horizon: Int = 4,
        notice: Int = 24,
        cancel: Int = 24,
    ): Answer =
        put(
            "booking/settings",
            this,
            null,
            mapOf(
                "slotMinutes" to slot,
                "bufferMinutes" to buffer,
                "horizonWeeks" to horizon,
                "noticeHours" to notice,
                "cancelHours" to cancel,
            ),
        )

    protected fun slotsOf(
        who: Member,
        client: String,
        query: String = "",
    ): List<JsonNode> =
        get("portal/booking/slots?clientId=$client$query", who)
            .also {
                check(it.status == 200) { "slots ${it.status}" }
            }.body!!["slots"]
            .toList()

    protected fun book(
        who: Member,
        client: String,
        slot: JsonNode,
        topic: String? = null,
    ): Answer =
        post(
            "portal/booking/meetings",
            who,
            mapOf("clientId" to client, "memberId" to slot["memberId"].asText(), "start" to slot["start"].asText()) +
                (topic?.let { mapOf("topic" to it) } ?: emptyMap()),
        )

    /** The invitation commands written for [meetingId], oldest first. */
    protected fun invites(meetingId: String): List<JsonNode> = outboxWhere("notify.calendar_invite.requested", "meetingId", meetingId)

    protected fun meetingBody(
        start: String,
        end: String,
        extra: Map<String, Any?> = emptyMap(),
    ): Map<String, Any?> = mapOf("title" to "Planning with the team", "start" to start, "end" to end) + extra

    protected fun attendee(who: Member) = mapOf("accountId" to who.sub, "kind" to "member")

    protected fun local(slot: JsonNode) = Instant.parse(slot["start"].asText()).atZone(sofia)
}
