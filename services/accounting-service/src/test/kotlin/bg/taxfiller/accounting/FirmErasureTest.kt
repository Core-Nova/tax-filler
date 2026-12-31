package bg.taxfiller.accounting

import bg.taxfiller.accounting.repository.AccountingErasure
import bg.taxfiller.records.erasure.ErasureBeans
import bg.taxfiller.records.erasure.ErasureCoverage
import bg.taxfiller.records.erasure.ErasureScenario
import bg.taxfiller.records.erasure.FirmErasureListener
import bg.taxfiller.records.erasure.ScopeErasureService
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired

/**
 * V48 (ADR 0007): the deletion of a firm and of a client group over the whole schema. A table added later fails the first
 * test until [AccountingErasure] says what happens to it and its migration guards it.
 */
class FirmErasureTest : AccountingTestBase() {
    @Autowired lateinit var listener: FirmErasureListener

    @Autowired lateinit var erasure: ScopeErasureService

    private val coverage by lazy { ErasureCoverage(jdbc, tx, AccountingErasure.PLAN, SEEDS) }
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
                "record_activity.record_id" to "{journal_entry.id}",
                "record_activity.kind" to "'created'",
                "accounting_profile.status" to "'active'",
                "vat_period.period" to "'2010-01'",
                "vat_period.status" to "'open'",
                "vat_import.files" to "'{}'::text[]",
                "vat_entry.status" to "'ready'",
                "vat_entry.ledger" to "'sales'",
                "vat_entry.source" to "'typed'",
                "sealed_content.record_id" to "{payroll_snapshot.id}",
                "payroll_person.status" to "'active'",
                "payroll_contract.status" to "'recorded'",
                "payroll_contract.data" to "jsonb_build_object('personId', {payroll_person.id}, 'startedOn', '1950-01-01')",
                "payroll_absence.status" to "'recorded'",
                "payroll_absence.data" to
                    "jsonb_build_object('contractId', {payroll_contract.id}, 'from', '1950-01-04', 'to', '1950-01-05')",
                "payroll_civil_payment.status" to "'recorded'",
                "payroll_civil_payment.data" to "jsonb_build_object('personId', {payroll_person.id}, 'paidOn', '1950-01-08')",
                "payroll_run.period" to "'1950-01'",
                "payroll_run.status" to "'open'",
                "book_account.status" to "'active'",
                "book_account.data" to "jsonb_build_object('code', '501')",
                "journal_entry.status" to "'draft'",
                "journal_entry.data" to "jsonb_build_object('entryDate', '2010-01-08', 'source', 'manual', 'currency', 'EUR')",
                "journal_line.credit" to "0",
                "item_settlement.item_entry" to "{journal_line.entry_id}",
                "item_settlement.item_line" to "{journal_line.line_no}::integer",
                "item_settlement.counter_entry" to "{journal_line.entry_id}",
                "item_settlement.counter_line" to "{journal_line.line_no}::integer",
                "bank_movement.status" to "'open'",
                "bank_movement.data" to
                    "jsonb_build_object('statementId', gen_random_uuid(), 'position', 1, 'bookingDate', '2010-01-08', 'accountId', {book_account.id})",
                "fixed_asset.status" to "'active'",
                "fixed_asset.data" to "jsonb_build_object('inventoryNumber', '1', 'acquiredOn', '2010-01-08')",
                "asset_depreciation.month" to "'2010-01'",
                "book_month.period" to "'2010-01'",
                "book_month.status" to "'open'",
                "book_year.period" to "'2010-12'",
                "book_year.status" to "'open'",
                "book_snapshot.record_id" to "{book_month.id}",
                "corporate_year.tax_year" to "2010",
                "corporate_year.status" to "'open'",
                "client_status.status" to "'former'",
                "client_status.since" to "timestamptz '1950-01-02 08:00+00'",
                "projection_time.key" to "{client}",
                "outbox_event.created_at" to "timestamptz '2020-01-02 08:00+00'",
                "outbox_event.payload" to "jsonb_build_object('firmId', {firm}, 'clientId', {client})",
            )
    }
}
