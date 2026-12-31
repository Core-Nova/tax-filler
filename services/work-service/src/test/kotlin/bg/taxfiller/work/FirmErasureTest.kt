package bg.taxfiller.work

import bg.taxfiller.records.erasure.ErasureBeans
import bg.taxfiller.records.erasure.ErasureCoverage
import bg.taxfiller.records.erasure.ErasureScenario
import bg.taxfiller.records.erasure.FirmErasureListener
import bg.taxfiller.records.erasure.ScopeErasureService
import bg.taxfiller.work.repository.WorkErasure
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired

/**
 * V48 (ADR 0007): the deletion of a firm and of a client group over the whole schema. A table added later fails the first
 * test until [WorkErasure] says what happens to it and its migration guards it.
 */
class FirmErasureTest : WorkTestBase() {
    @Autowired lateinit var listener: FirmErasureListener

    @Autowired lateinit var erasure: ScopeErasureService

    private val coverage by lazy { ErasureCoverage(jdbc, tx, WorkErasure.PLAN, SEEDS) }
    private val scenario by lazy { ErasureScenario(coverage, ErasureBeans(listener, erasure, jdbc, json)) }

    @Test
    fun `every table has a rule, and every table of a firm refuses rows of a deleted one`() {
        coverage.problems() shouldBe emptyList()
    }

    @Test
    fun `the deletion of a client group empties every table of it and nothing else, and nothing comes back`() {
        scenario.clientGroup() shouldBe emptyList()
    }

    @Test
    fun `the deletion of a firm empties every table of it and nothing else, and nothing comes back`() {
        scenario.firm() shouldBe emptyList()
    }

    private companion object {
        /** What the real schema wants of a row beyond its types, and the links that are no foreign keys. Made-up values. */
        val SEEDS =
            mapOf(
                "record_activity.record_id" to "{job.id}",
                "record_activity.kind" to "'created'",
                "job.status" to "'waiting'",
                "task.status" to "'open'",
                "doc_request.status" to "'sent'",
                "meeting.status" to "'scheduled'",
                "slot.status" to "'free'",
                "nra_letter.status" to "'received'",
                "approval.status" to "'sent'",
                "deadline.status" to "'upcoming'",
                "deadline.data" to "jsonb_build_object('entityId', gen_random_uuid())",
                "time_entry.status" to "'open'",
                "timesheet.status" to "'open'",
                "automation.status" to "'on'",
                "job_template.status" to "'active'",
                "registration.status" to "'preparing'",
                "automation_run.facts" to "jsonb_build_object('jobId', {job.id}::text)",
                "budget_alert.job_id" to "{job.id}",
                "budget_value_alert.job_id" to "{job.id}",
                "recurring_job.job_id" to "{job.id}",
                "template_use.target_type" to "'job'",
                "template_use.target_id" to "{job.id}",
                "firm_template.kind" to "'checklist'",
                "calendar_meeting.ends_at" to "timestamptz '2026-01-02 10:00+00'",
                "calendar_meeting.status" to "'scheduled'",
                "calendar_attendee.kind" to "'member'",
                "booking.ends_at" to "timestamptz '2026-01-02 10:00+00'",
                "booking.status" to "'booked'",
                "booking_setting.slot_minutes" to "30",
                "booking_hours.end_minute" to "600",
                "time_setting.rounding_minutes" to "15",
                "time_setting.rounding_mode" to "'up'",
                "rate_card.kind" to "'member'",
                "return_sync.case_id" to "{client_case.case_id}",
                "deadline_not_applicable.entity_id" to "{client_engagement.entity_id}",
                "deadline_not_applicable.rule_key" to "'vat_monthly'",
                "deadline_not_applicable.year" to "2026",
                "projection_time.key" to "{client}",
                "outbox_event.created_at" to "timestamptz '2020-01-02 08:00+00'",
                "outbox_event.payload" to "jsonb_build_object('firmId', {firm}, 'clientId', {client})",
            )
    }
}
