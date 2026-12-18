package bg.taxfiller.work

import com.fasterxml.jackson.databind.JsonNode
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.collections.shouldContainExactlyInAnyOrder
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.time.LocalDate

/** AF16: the calendar view merges meetings, deadlines (AF08) and absences (AF05), per scope and layer, for a range of days. */
class CalendarViewTest : CalendarTestBase() {
    private val range = "from=2027-01-11&to=2027-01-17"

    private fun items(
        who: Member,
        query: String = range,
    ): List<JsonNode> = get("calendar?$query", who).also { it.status shouldBe 200 }.body!!["items"].toList()

    private fun deadline(
        who: Member,
        due: String,
        jobId: String? = null,
        period: String = "2026-12",
    ): String =
        create(
            "deadlines",
            who,
            mapOf(
                "entityId" to someone(),
                "ruleKey" to "example-return",
                "year" to 2026,
                "period" to period,
                "due" to due,
                "title" to "Example return",
            ) +
                (jobId?.let { mapOf("jobId" to it) } ?: emptyMap()),
        ).also { it.status shouldBe 201 }.id

    @Test
    fun `the firm calendar merges the three layers by day, the personal one keeps what concerns the caller`() {
        val firm = newFirm()
        val me = accountant(firm)
        val membership = joined(me)
        val colleague = accountant(firm)
        val colleagueMembership = joined(colleague)
        val myJob = newJob(me, extra = mapOf("preparerId" to me.sub))
        val theirJob = newJob(colleague, extra = mapOf("preparerId" to colleague.sub))
        val mine = deadline(me, "2027-01-13", myJob.id)
        val theirs = deadline(colleague, "2027-01-14", theirJob.id, "2026-11")
        deadline(me, "2027-02-20", myJob.id, "2026-10")
        away(me, membership, LocalDate.parse("2027-01-12"), LocalDate.parse("2027-01-13"))
        away(colleague, colleagueMembership, LocalDate.parse("2027-01-15"), LocalDate.parse("2027-01-15"))
        val own = post("calendar/meetings", me, meetingBody()).body!!["id"].asText()
        val invited =
            post(
                "calendar/meetings",
                colleague,
                meetingBody(
                    "2027-01-12T10:00:00Z",
                    "2027-01-12T11:00:00Z",
                    mapOf(
                        "attendees" to listOf(attendee(me)),
                    ),
                ),
            ).body!!["id"].asText()
        val others = post("calendar/meetings", colleague, meetingBody("2027-01-16T10:00:00Z", "2027-01-16T11:00:00Z")).body!!["id"].asText()
        post("calendar/meetings", colleague, meetingBody("2027-03-01T10:00:00Z", "2027-03-01T11:00:00Z"))

        val firmView = get("calendar?$range", me).body!!
        firmView["scope"].asText() shouldBe "firm"
        firmView["layers"].map { it.asText() } shouldContainExactly listOf("meetings", "deadlines", "absences")
        val all = firmView["items"].toList()
        all.filter { it["layer"].asText() == "meetings" }.map { it["id"].asText() } shouldContainExactlyInAnyOrder
            listOf(own, invited, others)
        all.filter { it["layer"].asText() == "deadlines" }.map { it["id"].asText() } shouldContainExactlyInAnyOrder listOf(mine, theirs)
        all.filter { it["layer"].asText() == "absences" }.map { it["memberId"].asText() } shouldContainExactlyInAnyOrder
            listOf(me.sub, colleague.sub)
        all.map { it["date"].asText() } shouldBe all.map { it["date"].asText() }.sorted()

        val meeting = all.first { it["id"].asText() == invited }
        meeting["date"].asText() shouldBe "2027-01-12"
        meeting["title"].asText() shouldBe "Planning with the team"
        meeting["timeZone"].asText() shouldBe "Europe/Sofia"
        meeting["response"].asText() shouldBe "needs_action"
        meeting["start"].asText() shouldBe "2027-01-12T10:00:00Z"
        val absence = all.first { it["layer"].asText() == "absences" && it["memberId"].asText() == me.sub }
        absence["date"].asText() shouldBe "2027-01-12"
        absence["endDate"].asText() shouldBe "2027-01-13"
        all.first { it["id"].asText() == mine }["status"].asText() shouldBe "upcoming"
        all.first { it["id"].asText() == mine }["ruleKey"].asText() shouldBe "example-return"

        val personal = items(me, "$range&scope=me")
        personal.filter { it["layer"].asText() == "meetings" }.map { it["id"].asText() } shouldContainExactlyInAnyOrder listOf(own, invited)
        personal.first { it["id"].asText() == own }["response"].asText() shouldBe "accepted"
        personal.filter { it["layer"].asText() == "deadlines" }.map { it["id"].asText() } shouldContainExactly listOf(mine)
        personal.filter { it["layer"].asText() == "absences" }.map { it["memberId"].asText() } shouldContainExactly listOf(me.sub)
    }

    @Test
    fun `layers are switched with the layers parameter and a meeting is placed on its day in its own zone`() {
        val firm = newFirm()
        val me = accountant(firm)
        val membership = joined(me)
        deadline(me, "2027-01-13")
        away(me, membership, LocalDate.parse("2027-01-13"), LocalDate.parse("2027-01-13"))
        // 23:30 in Sofia (UTC+2) is the 12th; the same instant in Kolkata is already the 13th
        val late = post("calendar/meetings", me, meetingBody("2027-01-12T21:30:00Z", "2027-01-12T22:30:00Z")).body!!["id"].asText()
        val kolkata =
            post(
                "calendar/meetings",
                me,
                meetingBody(
                    "2027-01-12T21:30:00Z",
                    "2027-01-12T22:30:00Z",
                    mapOf(
                        "timeZone" to "Asia/Kolkata",
                    ),
                ),
            ).body!!["id"].asText()

        items(me, "$range&layers=deadlines").map { it["layer"].asText() }.distinct() shouldContainExactly listOf("deadlines")
        items(me, "$range&layers=absences,deadlines").map { it["layer"].asText() }.distinct() shouldContainExactlyInAnyOrder
            listOf("deadlines", "absences")
        val meetings = items(me, "$range&layers=meetings")
        meetings.first { it["id"].asText() == late }["date"].asText() shouldBe "2027-01-12"
        meetings.first { it["id"].asText() == kolkata }["date"].asText() shouldBe "2027-01-13"
        // a range starting at the end of that Sofia day still holds both (they end on the 13th at 00:30)
        items(me, "from=2027-01-13&to=2027-01-13&layers=meetings").map { it["id"].asText() } shouldContainExactlyInAnyOrder
            listOf(late, kolkata)
        items(me, "from=2027-01-14&to=2027-01-14&layers=meetings") shouldBe emptyList()
    }

    @Test
    fun `the range, scope and layers are checked`() {
        val me = accountant(newFirm())
        get("calendar?from=2027-01-11", me).body!!["errors"][0]["code"].asText() shouldBe "required"
        get("calendar?from=nope&to=2027-01-12", me).body!!["errors"][0]["code"].asText() shouldBe "invalid"
        get("calendar?from=2027-01-12&to=2027-01-11", me).body!!["errors"][0]["code"].asText() shouldBe "before_from"
        get("calendar?from=2027-01-01&to=2027-06-01", me).body!!["errors"][0]["code"].asText() shouldBe "too_long"
        get("calendar?$range&scope=everyone", me).body!!["errors"][0]["field"].asText() shouldBe "scope"
        get("calendar?$range&layers=meetings,tasks", me).body!!["errors"][0]["field"].asText() shouldBe "layers"
        get("calendar?from=2027-01-01&to=2027-03-03", me).status shouldBe 200
        get(range.let { "calendar?$it" }, member(newFirm(), "read-only")).status shouldBe 200
    }

    @Test
    fun `restricted clients' deadlines and meetings are left out for members who are not assigned, and other firms see nothing`() {
        val firm = newFirm()
        val organiser = accountant(firm)
        val assigned = accountant(firm)
        val outsider = accountant(firm)
        val client = someone()
        restrict(firm, client, organiser.sub, assigned.sub)
        val job = newJob(organiser, client, mapOf("preparerId" to organiser.sub))
        val hiddenDeadline = deadline(organiser, "2027-01-13", job.id)
        val hiddenMeeting = post("calendar/meetings", organiser, meetingBody(extra = mapOf("clientId" to client))).body!!["id"].asText()
        val visible = post("calendar/meetings", organiser, meetingBody()).body!!["id"].asText()

        items(outsider).map { it["id"].asText() } shouldContainExactly listOf(visible)
        items(assigned).map { it["id"].asText() } shouldContainExactlyInAnyOrder listOf(visible, hiddenMeeting, hiddenDeadline)
        items(partner(firm)).map { it["id"].asText() } shouldContainExactlyInAnyOrder listOf(visible, hiddenMeeting, hiddenDeadline)
        items(accountant(newFirm())) shouldBe emptyList()
    }
}
