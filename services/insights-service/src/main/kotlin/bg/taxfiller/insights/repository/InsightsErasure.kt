package bg.taxfiller.insights.repository

import bg.taxfiller.records.erasure.Erased
import bg.taxfiller.records.erasure.ErasurePlan
import bg.taxfiller.records.erasure.TableRule

/**
 * V48 (ADR 0007): what the deletion of a firm or of one client group does with every table of insights-service. All of it
 * is a copy made from events; the mark keeps a rebuild from the streams from bringing it back.
 */
object InsightsErasure {
    private val FACTS: List<TableRule> =
        ErasurePlan.ofClient(
            "search_doc",
            "today_item",
            "deadline_fact",
            "invoice_fact",
            "request_fact",
            "triage_fact",
            "feedback_fact",
            "meeting_fact",
            "message_fact",
        ) +
            Erased(
                "time_entry_fact",
                "firm_id = :firm and (client_id = :client or job_id in " +
                    "(select job_id from job_fact where firm_id = :firm and client_id = :client))",
            ) + Erased("job_fact", Erased.OF_CLIENT)

    private val OF_THE_FIRM: List<TableRule> =
        ErasurePlan.firmOnly("a member's weeks and hours, no client group in them", "time_fact", "capacity_fact") +
            ErasurePlan.firmOnly(ErasurePlan.MEMBERS, "member_directory", "absence_fact") +
            ErasurePlan.firmOnly("the time of the newest event", "projection_state")

    /** A table of libs/records nothing here writes to; emptied all the same. */
    private val UNUSED: List<TableRule> =
        ErasurePlan.firmOnly("insights-service has no records of its own and writes no history", "record_activity")

    val PLAN =
        ErasurePlan(
            FACTS + OF_THE_FIRM + UNUSED + ErasurePlan.IDEMPOTENCY_KEYS + ErasurePlan.OUTBOX + ErasurePlan.ACCESS + ErasurePlan.MARK +
                ErasurePlan.FLYWAY,
        )
}
