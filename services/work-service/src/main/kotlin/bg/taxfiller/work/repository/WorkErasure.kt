package bg.taxfiller.work.repository

import bg.taxfiller.records.erasure.Erased
import bg.taxfiller.records.erasure.ErasurePlan
import bg.taxfiller.records.erasure.GoesWith
import bg.taxfiller.records.erasure.TableRule

/**
 * V48 (ADR 0007): what the deletion of a firm or of one client group does with every table of work-service. Time that was
 * worked for a client group goes with it; the firm's weeks keep their totals (minutes, no client group in them).
 */
object WorkErasure {
    private const val JOBS_OF_CLIENT = "select id from job where firm_id = :firm and client_id = :client"

    /** An entity is known here only through its engagements and deadlines. */
    private const val ENTITIES_OF_CLIENT =
        "select entity_id::text from client_engagement where firm_id = :firm and client_id = :client " +
            "union all select data ->> 'entityId' from deadline where firm_id = :firm and client_id = :client " +
            "union all select data ->> 'entityId' from registration where firm_id = :firm and client_id = :client"

    private val RECORDS =
        listOf(
            "task",
            "job",
            "doc_request",
            "meeting",
            "slot",
            "nra_letter",
            "approval",
            "deadline",
            "time_entry",
            "timesheet",
            "automation",
            "job_template",
            "registration",
        )

    /** Rows that only point at a job, a request, a deadline or a case: before what they point at. */
    private val DETAILS: List<TableRule> =
        listOf(
            ErasurePlan.ofRecords("record_activity", "record_id", RECORDS + listOf("calendar_meeting", "booking")),
            ErasurePlan.IDEMPOTENCY_KEYS,
            ErasurePlan.OUTBOX,
            Erased(
                "automation_run",
                "firm_id = :firm and (facts ->> 'clientId' = :client::text " +
                    "or facts ->> 'jobId' in (select id::text from job where firm_id = :firm and client_id = :client) " +
                    "or facts ->> 'deadlineId' in (select id::text from deadline where firm_id = :firm and client_id = :client))",
            ),
            ErasurePlan.ofRecords("template_use", "target_id", "job", "doc_request"),
            ErasurePlan.ofRecords("budget_alert", "job_id", "job"),
            ErasurePlan.ofRecords("budget_value_alert", "job_id", "job"),
            ErasurePlan.ofRecords("recurring_job", "job_id", "job"),
            Erased(
                "return_sync",
                "firm_id = :firm and case_id in (select case_id from client_case where firm_id = :firm and client_id = :client)",
            ),
            Erased("deadline_not_applicable", "firm_id = :firm and entity_id::text in ($ENTITIES_OF_CLIENT)"),
            Erased("running_timer", "firm_id = :firm and (client_id = :client or job_id in ($JOBS_OF_CLIENT))"),
            Erased("time_value", "firm_id = :firm and (client_id = :client or job_id in ($JOBS_OF_CLIENT))"),
        ) + ErasurePlan.ofClient("deadline_alert", "billing_hold", "booking") +
            listOf(
                GoesWith("job_checklist", "job"),
                GoesWith("calendar_attendee", "calendar_meeting"),
                GoesWith("calendar_reminder_sent", "calendar_meeting"),
                GoesWith("calendar_rsvp_use", "calendar_meeting"),
                GoesWith("firm_template_version", "firm_template"),
            )

    private val OF_THE_FIRM: List<TableRule> =
        ErasurePlan.firmOnly(
            "the firm's own settings and templates, no client group in them",
            "firm_template",
            "capacity_setting",
            "time_setting",
            "rate_card",
            "booking_setting",
            "booking_hours",
        ) + ErasurePlan.firmOnly("ids of events that were handled", "consumed_event") +
            ErasurePlan.firmOnly(ErasurePlan.MEMBERS, "member_directory", "member_absence")

    val PLAN =
        ErasurePlan(
            DETAILS +
                ErasurePlan.ofClient(
                    RECORDS + listOf("calendar_meeting", "client_case", "client_engagement", "client_team", "client_status"),
                ) +
                OF_THE_FIRM + ErasurePlan.ACCESS + ErasurePlan.MARK + ErasurePlan.FLYWAY,
        )
}
