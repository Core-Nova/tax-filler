package bg.taxfiller.billing.repository

import bg.taxfiller.records.erasure.Erased
import bg.taxfiller.records.erasure.ErasurePlan
import bg.taxfiller.records.erasure.Rewritten
import bg.taxfiller.records.erasure.Stays
import bg.taxfiller.records.erasure.TableRule

/**
 * V48 (ADR 0007): what the deletion of a firm or of one client group does with every table of billing-service. The invoices
 * here are the firm's own to its clients. What a person bought from the platform (plans) belongs to their account and stays.
 */
object BillingErasure {
    private const val INVOICES = "select id from invoice where firm_id = :firm and client_id = :client"
    private const val STATEMENTS = "select document_id from statement_import where firm_id = :firm and client_id = :client"
    private const val WORKSPACE = "a client slot of the firm's workspace, by season and taxpayer, no client group in it"
    private const val OF_A_PERSON = "a plan a person bought from the platform: it goes with their account (V42)"

    private val DETAILS: List<TableRule> =
        listOf(
            ErasurePlan.ofRecords("record_activity", "record_id", "invoice", "extra_work", "payment", "payment_method"),
            ErasurePlan.IDEMPOTENCY_KEYS,
            ErasurePlan.OUTBOX,
            Erased("invoice_reminder", "firm_id = :firm and invoice_id in ($INVOICES)"),
            Erased("statement_match", "firm_id = :firm and (invoice_id in ($INVOICES) or document_id in ($STATEMENTS))"),
        )

    private val RECORDS: List<TableRule> =
        ErasurePlan.ofClient(
            "statement_import",
            "payment_refund",
            "payment_attempt",
            "checkout_session",
            "payment",
            "payment_method",
            "extra_work",
            "invoice",
        )

    private val OF_THE_FIRM: List<TableRule> =
        ErasurePlan.firmOnly(
            "the firm's own settings and numbers",
            "billing_settings",
            "statement_matching_settings",
            "invoice_number_series",
        ) +
            ErasurePlan.firmOnly("ids of events that were handled", "consumed_event", "provider_event") +
            Erased("slot_use", null, "workspace_id = :firm", WORKSPACE) +
            Erased("slot_entitlement", null, "workspace_id = :firm", WORKSPACE)

    private val KEPT: List<TableRule> =
        listOf("plan_purchase", "plan_checkout", "plan_confirmation", "plan_holder_erasure").map { Stays(it, OF_A_PERSON) }

    val PLAN =
        ErasurePlan(
            DETAILS + RECORDS + OF_THE_FIRM + KEPT + ErasurePlan.ACCESS + ErasurePlan.MARK + ErasurePlan.FLYWAY,
            listOf(
                Rewritten(
                    "statement_match",
                    "client_ids = array_remove(client_ids, :client), candidates = array(select c from unnest(candidates) c " +
                        "where exists (select 1 from invoice i where i.id = c))",
                    ofClient = "firm_id = :firm and :client = any (client_ids)",
                ),
                Rewritten("statement_matching_settings", "own_client_id = null", ofClient = "firm_id = :firm and own_client_id = :client"),
            ),
        )
}
