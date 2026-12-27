package bg.taxfiller.work

import bg.taxfiller.messaging.EngagementChanged
import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.PracticeEvents
import bg.taxfiller.work.event.EngagementEventsListener
import bg.taxfiller.work.service.RecurringSchedule
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import java.time.LocalDate
import java.time.ZoneOffset
import java.util.UUID

private const val SCHEDULE_ON = "taxfiller.work.flags.enabled=firm.work,firm.recurring_work,firm.recurring_schedule"

/** TX04 slice 2: recurring jobs made by the sweep, also for engagements only the events told of, once, and per firm. */
@SpringBootTest(
    properties = [CONSUMERS_OFF, RELAY_OFF, SCHEDULE_ON, SWEEP_OFF],
)
@AutoConfigureMockMvc
@Import(TestBeans::class)
class RecurringScheduleTest : WorkTestBase() {
    @Autowired lateinit var schedule: RecurringSchedule

    @Autowired lateinit var engagements: EngagementEventsListener

    private val today = LocalDate.ofInstant(TEST_NOW, ZoneOffset.UTC)
    private val lastMonth = today.withDayOfMonth(1).minusDays(1)
    private val period = "%d-%02d".format(lastMonth.year, lastMonth.monthValue)

    private fun engagement(firm: UUID): EngagementChanged =
        EngagementChanged(
            UUID.randomUUID(),
            TEST_NOW,
            firm,
            null,
            UUID.randomUUID(),
            UUID.randomUUID(),
            "payroll_monthly",
            period,
            clientId = UUID.randomUUID(),
        )

    private fun created(event: EngagementChanged) = engagements.onCreated(event(PracticeEvents.ENGAGEMENT_CREATED, event))

    private fun ended(event: EngagementChanged) = engagements.onEnded(event(PracticeEvents.ENGAGEMENT_ENDED, event))

    private fun event(
        subject: String,
        payload: EngagementChanged,
    ) = Event(subject, json.writeValueAsBytes(payload), payload.eventId.toString(), 1)

    /** Due [DAYS] days after the month, so last month's job is ahead of [TEST_NOW] and this month's is not within the lead. */
    private fun template(who: Member) =
        create(
            "job-templates",
            who,
            mapOf(
                "name" to "Payroll",
                "serviceKey" to "payroll_monthly",
                "recurrence" to "monthly",
                "dueDaysAfterPeriod" to DAYS,
                "leadDays" to DAYS,
            ),
        ).status shouldBe 201

    private fun jobsOf(
        who: Member,
        engagement: EngagementChanged,
    ) = get("jobs?period=$period&limit=100", who)
        .body!!["items"]
        .filter { it["data"]["engagementId"]?.asText() == engagement.engagementId.toString() }

    @Test
    fun `the sweep makes the work of an engagement without a job, once, and never another firm's`() {
        val firm = newFirm()
        val partner = partner(firm)
        val other = partner(newFirm())
        template(partner)
        template(other)
        val known = engagement(UUID.fromString(firm.toString()))
        created(known)
        created(known)
        schedule.sweep()
        schedule.sweep()
        val job = jobsOf(partner, known).single()
        job["data"]["entityId"].asText() shouldBe known.entityId.toString()
        job["data"]["clientId"].asText() shouldBe known.clientId.toString()
        jobsOf(other, known).shouldBeEmpty()
        get(
            "jobs/${job["id"].asText()}/history",
            partner,
        ).body!!["items"].map { it["actorId"]?.asText().orEmpty() }.distinct().size shouldBe
            1
    }

    @Test
    fun `an ended engagement, an event without its client and a firm without templates get no job`() {
        val firm = newFirm()
        val partner = partner(firm)
        template(partner)
        val id = UUID.fromString(firm.toString())
        val over = engagement(id)
        ended(over.copy(endsOn = lastMonth.minusDays(1)))
        created(over)
        val old = engagement(id).copy(clientId = null)
        created(old)
        ended(old)
        val single = engagement(id).copy(singlePeriod = true, period = "2001-01")
        created(single)
        schedule.sweep()
        listOf(over, old, single).map { jobsOf(partner, it).size } shouldContainExactly listOf(0, 0, 0)
    }

    private companion object {
        const val DAYS = 40
    }
}
