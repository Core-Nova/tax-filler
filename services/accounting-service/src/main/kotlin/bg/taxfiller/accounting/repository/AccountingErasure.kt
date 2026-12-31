package bg.taxfiller.accounting.repository

import bg.taxfiller.records.erasure.Erased
import bg.taxfiller.records.erasure.ErasurePlan
import bg.taxfiller.records.erasure.GoesWith
import bg.taxfiller.records.erasure.TableRule

/**
 * V48 (ADR 0007): what the deletion of a firm or of one client group does with every table of accounting-service. Unlike
 * the erasure of one entity ([JdbcErasureRepository]) it leaves nothing: whether the retention period stands against it
 * was asked before.
 */
object AccountingErasure {
    /** Tables with their own id and client group, each before what it refers to. */
    private val RECORDS =
        listOf(
            "vat_entry",
            "vat_period",
            "corporate_year",
            "payroll_run",
            "payroll_absence",
            "payroll_civil_payment",
            "payroll_contract",
            "payroll_person",
            "journal_entry",
            "bank_movement",
            "fixed_asset",
            "book_account",
            "book_month",
            "book_year",
            "accounting_profile",
        )

    private const val RUNS = "select id from payroll_run where firm_id = :firm and client_id = :client"
    private const val ENTRIES = "select id from journal_entry where firm_id = :firm and client_id = :client"
    private const val MOVEMENTS = "select id from bank_movement where firm_id = :firm and client_id = :client"
    private const val PERIODS =
        "select id from book_month where firm_id = :firm and client_id = :client " +
            "union all select id from book_year where firm_id = :firm and client_id = :client"
    private val SEALED =
        ErasurePlan.idsOf(RECORDS) +
            " union all select id from payroll_run_input where firm_id = :firm and run_id in ($RUNS)" +
            " union all select id from payroll_snapshot where firm_id = :firm and run_id in ($RUNS)"

    /** Rows that hang on a record: before it, as sealed values and histories find their client group only through it. */
    private val DETAILS: List<TableRule> =
        listOf(
            Erased("sealed_content", "firm_id = :firm and record_id in ($SEALED)"),
            ErasurePlan.ofRecords("record_activity", "record_id", RECORDS),
            ErasurePlan.IDEMPOTENCY_KEYS,
            ErasurePlan.OUTBOX,
            Erased("bank_match", "firm_id = :firm and (movement_id in ($MOVEMENTS) or entry_id in ($ENTRIES))"),
            Erased("book_snapshot", "firm_id = :firm and record_id in ($PERIODS)"),
            Erased("posting_rule_override", Erased.OF_CLIENT),
            GoesWith("vat_import", "vat_period"),
            GoesWith("vat_snapshot", "vat_period"),
            GoesWith("vat_snapshot_file", "vat_snapshot"),
            GoesWith("corporate_result", "corporate_year"),
            GoesWith("corporate_snapshot", "corporate_year"),
            GoesWith("payroll_run_input", "payroll_run"),
            GoesWith("payroll_snapshot", "payroll_run"),
            GoesWith("journal_line", "journal_entry"),
            GoesWith("item_settlement", "journal_line"),
            GoesWith("asset_depreciation", "journal_entry"),
        )

    /** A reversal refers to the entry it reverses, which is older. */
    private fun ofRecord(table: String): Erased =
        Erased(table, Erased.OF_CLIENT, orderBy = "created_at desc, id".takeIf { table == "journal_entry" })

    val PLAN =
        ErasurePlan(
            DETAILS + RECORDS.map(::ofRecord) + ErasurePlan.firmOnly("the firm's own choices", "accounting_setting") +
                Erased("client_status", Erased.OF_CLIENT) + ErasurePlan.ACCESS + ErasurePlan.MARK + ErasurePlan.FLYWAY,
        )
}
