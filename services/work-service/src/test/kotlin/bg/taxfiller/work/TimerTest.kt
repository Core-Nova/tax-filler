package bg.taxfiller.work

import io.kotest.matchers.longs.shouldBeInRange
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test

/** AF24: the member's timer: one at a time, kept on the server, stopped into a time entry by the firm's rounding rule. */
class TimerTest : TimeTrackingTestBase() {
    @Test
    fun `starting a timer on another job stops the first into an entry, and only one timer exists`() {
        val firm = newFirm()
        val me = accountant(firm)
        val first = newJob(me)
        val second = newJob(me)

        val started = startTimer(me, mapOf("jobId" to first.id))
        started.status shouldBe 200
        started.body!!["timer"]["jobId"].asText() shouldBe first.id
        started.body!!["timer"]["paused"].asBoolean() shouldBe false
        started.body!!["timer"]["billable"].asBoolean() shouldBe true
        startTimer(me, mapOf("jobId" to first.id)).body!!["stoppedEntryId"].isNull shouldBe true
        timerRows(me) shouldBe 1

        ran(me, 1470)
        val again = startTimer(me, mapOf("jobId" to second.id))
        again.body!!["timer"]["jobId"].asText() shouldBe second.id
        again.body!!["stoppedMinutes"].asInt() shouldBe 25
        timerRows(me) shouldBe 1

        val entry = get("time-entries/${again.body!!["stoppedEntryId"].asText()}", me).body!!
        entry["data"]["minutes"].asInt() shouldBe 25
        entry["data"]["source"].asText() shouldBe "timer"
        entry["data"]["jobId"].asText() shouldBe first.id
        entry["data"]["memberId"].asText() shouldBe me.sub
        entry["data"]["billable"].asBoolean() shouldBe true
        entry["data"]["week"].asText() shouldBe thisWeek()
        get("jobs/${first.id}", me).body!!["data"]["spentHours"].decimalValue().toDouble() shouldBe 0.42
    }

    @Test
    fun `the timer is the server's, read back with its elapsed time, paused and resumed`() {
        val firm = newFirm()
        val me = accountant(firm)
        val job = newJob(me)
        startTimer(me, mapOf("jobId" to job.id)).status shouldBe 200
        ran(me, 600)
        val running = get("timer", me).body!!
        running["timer"]["elapsedSeconds"].asLong().shouldBeInRange(600L..602L)
        running["serverTime"].isTextual shouldBe true

        val paused = post("timer/pause", me, emptyMap<String, Any>()).body!!
        paused["timer"]["paused"].asBoolean() shouldBe true
        val frozen = paused["timer"]["elapsedSeconds"].asLong()
        frozen.shouldBeInRange(600L..602L)
        get("timer", me).body!!["timer"]["elapsedSeconds"].asLong() shouldBe frozen
        post("timer/pause", me, emptyMap<String, Any>()).status shouldBe 200

        val resumed = startTimer(me, mapOf("jobId" to job.id)).body!!
        resumed["timer"]["paused"].asBoolean() shouldBe false
        resumed["timer"]["elapsedSeconds"].asLong().shouldBeInRange(frozen..(frozen + 2))
        post("timer/resume", me, emptyMap<String, Any>()).body!!["timer"]["paused"].asBoolean() shouldBe false
    }

    @Test
    fun `stop rounds by the firm's rule, takes a note, and a stop right after the start logs nothing`() {
        val firm = newFirm()
        val partner = partner(firm)
        val me = accountant(firm)
        val job = newJob(me)
        put("time-settings/rounding", partner, null, mapOf("minutes" to 15, "mode" to "up")).status shouldBe 204

        startTimer(me, mapOf("jobId" to job.id))
        ran(me, 1470)
        val stopped = post("timer/stop", me, mapOf("note" to "Example call"))
        stopped.status shouldBe 200
        stopped.body!!["minutes"].asInt() shouldBe 30
        stopped.body!!["entry"]["data"]["minutes"].asInt() shouldBe 30
        stopped.body!!["entry"]["data"]["note"].asText() shouldBe "Example call"
        timerRows(me) shouldBe 0
        get("timer", me).body!!["timer"].isNull shouldBe true
        post("timer/stop", me, emptyMap<String, Any>()).body!!["errors"][0]["code"].asText() shouldBe "no_timer"

        put("time-settings/rounding", partner, null, mapOf("minutes" to 10, "mode" to "nearest")).status shouldBe 204
        startTimer(me, mapOf("jobId" to job.id))
        ran(me, 14 * 60 + 40)
        post("timer/stop", me, emptyMap<String, Any>()).body!!["minutes"].asInt() shouldBe 10

        startTimer(me, mapOf("taskId" to null, "billable" to false))
        // an hour ahead, not a second: the service counts with its own clock, so a pause between this update and the
        // stop must not turn the zero elapsed time into one second (which rounds up to a whole step)
        inFirm(firm) {
            jdbc
                .sql(
                    "update running_timer set segment_started_at = now() + interval '1 hour' where member_sub = ?",
                ).param(me.sub)
                .update()
        }
        val empty = post("timer/stop", me, emptyMap<String, Any>()).body!!
        empty["minutes"].asInt() shouldBe 0
        empty["entry"].isNull shouldBe true
        timerRows(me) shouldBe 0
    }

    @Test
    fun `a stop the week's lock refuses keeps the timer, and a discard removes it without an entry`() {
        val firm = newFirm()
        val me = accountant(firm)
        startTimer(me)
        ran(me, 1470)
        val path = "timesheets/${me.sub}/${thisWeek()}"
        val week = get(path, me)
        postAt("$path/submit", me, week.ifMatch(), null).status shouldBe 200

        val refused = post("timer/stop", me, emptyMap<String, Any>())
        refused.status shouldBe 409
        refused.code shouldBe "record_locked"
        timerRows(me) shouldBe 1

        delete("timer", me, null).status shouldBe 204
        timerRows(me) shouldBe 0
        get("time-entries?member=${me.sub}&week=${thisWeek()}", me).body!!["items"].size() shouldBe 0
        delete("timer", me, null).status shouldBe 400
    }

    @Test
    fun `a timer needs time submit, a job or task the member reaches, and is never another member's`() {
        val firm = newFirm()
        val me = accountant(firm)
        val other = accountant(firm)
        val job = newJob(me)
        post("timer/start", member(firm, "read-only"), emptyMap<String, Any>()).status shouldBe 403
        startTimer(me, mapOf("jobId" to someone())).body!!["errors"][0]["field"].asText() shouldBe "jobId"
        startTimer(me, mapOf("taskId" to someone())).body!!["errors"][0]["field"].asText() shouldBe "taskId"

        val client = someone()
        val restricted = newJob(me, client)
        restrict(firm, client, me.sub)
        startTimer(other, mapOf("jobId" to restricted.id)).status shouldBe 400

        startTimer(me, mapOf("jobId" to job.id)).status shouldBe 200
        get("timer", other).body!!["timer"].isNull shouldBe true
        post("timer/pause", other, emptyMap<String, Any>()).body!!["errors"][0]["code"].asText() shouldBe "no_timer"
        timerRows(me) shouldBe 1
        timerRows(other) shouldBe 0
    }

    @Test
    fun `the timer is another firm's business in no way`() {
        val me = accountant(newFirm())
        val stranger = accountant(newFirm())
        startTimer(me)
        get("timer", stranger).body!!["timer"].isNull shouldBe true
        timerRows(stranger) shouldBe 0
    }
}
