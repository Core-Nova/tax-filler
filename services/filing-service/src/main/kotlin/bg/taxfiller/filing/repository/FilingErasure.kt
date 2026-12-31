package bg.taxfiller.filing.repository

import bg.taxfiller.records.erasure.Erased
import bg.taxfiller.records.erasure.ErasurePlan
import bg.taxfiller.records.erasure.Rewritten
import bg.taxfiller.records.erasure.Stays
import bg.taxfiller.records.erasure.TableRule

/**
 * V48 (ADR 0007): what the deletion of a firm or of one client group does with every table of filing-service. A return belongs
 * to its taxpayer. The returns of the managed taxpayers a deleted firm's workspace still held go, each with its own
 * `case.deleted` ([bg.taxfiller.filing.service.FirmErasurePolicy]); a person's own return, filled in for a firm or claimed from
 * its workspace, stays hers and only loses the firm.
 */
object FilingErasure {
    private const val OF_A_CASE = "goes with its return (on delete cascade)"
    private const val OF_A_PERSON = "a taxpayer's, not the firm's: it goes with the account, or with the managed taxpayer's returns"

    private val OF_THE_FIRM: List<TableRule> =
        listOf(Erased("portal_contact_access", Erased.OF_CLIENT), ErasurePlan.SENT_OUTBOX)

    private val CASES: List<TableRule> =
        listOf(Stays("tax_case", "deleted one by one for the workspace's managed taxpayers; a person's own loses the firm and stays")) +
            listOf(
                "answer",
                "proposal",
                "item",
                "taxpayer_details",
                "computation",
                "case_history",
                "document_request",
                "document_request_item",
                "link_decision",
                "draft_warning",
                "plan_performance_due",
            ).map { Stays(it, OF_A_CASE) }

    private val OTHERS: List<TableRule> =
        listOf("taxpayer_data_key", "health_consent", "reminder_log", "erased_user").map { Stays(it, OF_A_PERSON) } +
            Stays("processed_event", "ids of events that were handled") +
            Stays("erased_workspace_taxpayer", "ids of the taxpayers whose returns are being deleted; empty when it is done")

    val PLAN =
        ErasurePlan(
            OF_THE_FIRM + CASES + OTHERS + ErasurePlan.MARK + ErasurePlan.FLYWAY,
            listOf(
                Rewritten("tax_case", "workspace_id = null", ofFirm = "workspace_id = :firm"),
                Rewritten(
                    "tax_case",
                    "firm_id = null, firm_client_id = null",
                    ofFirm = "firm_id = :firm",
                    ofClient = "firm_id = :firm and firm_client_id = :client",
                ),
            ),
        )
}
