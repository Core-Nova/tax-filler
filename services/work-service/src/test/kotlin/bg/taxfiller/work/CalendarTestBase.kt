package bg.taxfiller.work

import com.fasterxml.jackson.databind.JsonNode
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.post

const val CALENDAR_ON =
    "taxfiller.work.flags.enabled=firm.work,firm.calendar,firm.deadline_generation,firm.templates,firm.absence_cover,firm.reports"
const val CALENDAR_KEYS = "taxfiller.work.calendar.rsvp-keys=k2:test-signing-secret-two-0001,k1:test-signing-secret-one-0002"
const val CALENDAR_WEB = "taxfiller.work.calendar.web-base=http://localhost:8082"

/** The calendar tests' application: `firm.calendar` on, the answer-link keys and the web base set, sweeps off (tests drive them). */
@SpringBootTest(properties = [CONSUMERS_OFF, RELAY_OFF, CALENDAR_ON, SWEEP_OFF, CALENDAR_KEYS, CALENDAR_WEB])
abstract class CalendarTestBase : WorkTestBase() {
    protected fun meetingBody(
        start: String = "2027-01-12T08:00:00Z",
        end: String = "2027-01-12T09:00:00Z",
        extra: Map<String, Any?> = emptyMap(),
    ): Map<String, Any?> = mapOf("title" to "Planning with the team", "start" to start, "end" to end) + extra

    protected fun attendee(
        who: Member,
        kind: String = "member",
    ) = mapOf("accountId" to who.sub, "kind" to kind)

    /** A public POST (no token): the one-click answer link. */
    protected fun rsvp(token: String): Answer =
        read(
            mvc
                .post("/v1/calendar/rsvp") {
                    contentType = MediaType.APPLICATION_JSON
                    content = json.writeValueAsString(mapOf("token" to token))
                }.andReturn()
                .response,
        )

    /** The invitation commands written for [meetingId], oldest first. */
    protected fun invites(meetingId: String): List<JsonNode> = outboxWhere("notify.calendar_invite.requested", "meetingId", meetingId)

    /** The token of the accept or decline link of an invitation command. */
    protected fun tokenOf(
        command: JsonNode,
        field: String = "acceptLink",
    ): String = command[field].asText().substringAfter("token=")

    /** The reminder notices (`notify.requested`) written for [meetingId], oldest first. */
    protected fun reminders(meetingId: String): List<JsonNode> =
        jdbc
            .sql(
                "select payload::text from outbox_event where subject = 'notify.requested' and payload -> 'refs' ->> 'meetingId' = ? " +
                    "order by created_at, id",
            ).param(meetingId)
            .query(String::class.java)
            .list()
            .map { json.readTree(it) }
}
