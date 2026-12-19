package bg.taxfiller.work

import io.kotest.matchers.shouldBe
import org.springframework.boot.test.context.SpringBootTest
import java.time.LocalDate

const val TIME_TRACKING_ON = "taxfiller.work.flags.enabled=firm.work,firm.time_tracking,firm.reports"

/** The time tracking tests' application: `firm.time_tracking` on. Time passes by moving the timer's start back, not by waiting. */
@SpringBootTest(properties = [CONSUMERS_OFF, RELAY_OFF, TIME_TRACKING_ON, SWEEP_OFF])
abstract class TimeTrackingTestBase : WorkTestBase() {
    /** The timer of [who] has been running [seconds] longer than it has. */
    protected fun ran(
        who: Member,
        seconds: Long,
    ) {
        inFirm(who.firm) {
            jdbc
                .sql(
                    "update running_timer set segment_started_at = segment_started_at - make_interval(secs => ?), " +
                        "started_at = started_at - make_interval(secs => ?) where member_sub = ?",
                ).params(seconds.toDouble(), seconds.toDouble(), who.sub)
                .update()
        }
    }

    protected fun timerRows(who: Member): Int =
        inFirm(who.firm) {
            jdbc
                .sql("select count(*) from running_timer where member_sub = ?")
                .param(who.sub)
                .query(Int::class.java)
                .single()
        }

    protected fun today(): LocalDate = LocalDate.now(FIXED_CLOCK)

    protected fun thisWeek(): String =
        bg.taxfiller.work.model.IsoWeeks
            .of(today())

    protected fun startTimer(
        who: Member,
        body: Map<String, Any?> = emptyMap(),
    ): Answer = post("timer/start", who, body)

    protected fun setRate(
        partner: Member,
        member: Member,
        billable: Double?,
        cost: Double?,
    ) {
        put("time-settings/members/${member.sub}", partner, null, mapOf("billableRate" to billable, "costRate" to cost)).status shouldBe 204
    }
}
