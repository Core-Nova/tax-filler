package bg.taxfiller.billing

import bg.taxfiller.billing.repository.BillingErasure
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
 * test until [BillingErasure] says what happens to it and its migration guards it.
 */
class FirmErasureTest : BillingTestBase() {
    @Autowired lateinit var listener: FirmErasureListener

    @Autowired lateinit var erasure: ScopeErasureService

    private val coverage by lazy { ErasureCoverage(jdbc, tx, BillingErasure.PLAN, SEEDS) }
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
                "record_activity.record_id" to "{invoice.id}",
                "record_activity.kind" to "'created'",
                "invoice.status" to "'paid'",
                "invoice.data" to "jsonb_build_object('issueDate', '2010-05-05')",
                "extra_work.status" to "'open'",
                "payment.invoice_id" to "{invoice.id}",
                "payment.currency" to "'EUR'",
                "payment.method" to "'cash'",
                "payment.source" to "'manual'",
                "checkout_session.status" to "'paid'",
                "checkout_session.currency" to "'EUR'",
                "payment_method.kind" to "'card'",
                "payment_method.status" to "'removed'",
                "payment_attempt.kind" to "'charge'",
                "payment_attempt.status" to "'succeeded'",
                "payment_attempt.currency" to "'EUR'",
                "statement_import.format" to "'mt940'",
                "statement_import.status" to "'proposed'",
                "statement_match.invoice_id" to "{invoice.id}",
                "statement_match.currency" to "'EUR'",
                "statement_match.status" to "'confirmed'",
                "statement_match.client_ids" to "array[{client}::uuid]",
                "invoice_reminder.invoice_id" to "{invoice.id}",
                "invoice_reminder.source" to "'manual'",
                "payment_refund.currency" to "'EUR'",
                "payment_refund.status" to "'succeeded'",
                "payment_refund.settled_at" to "timestamptz '2020-01-02 08:00+00'",
                "slot_use.workspace_id" to "{firm}",
                "slot_use.season" to "2026",
                "slot_entitlement.workspace_id" to "{firm}",
                "slot_entitlement.season" to "2026",
                "projection_time.key" to "{client}",
                "outbox_event.payload" to "jsonb_build_object('firmId', {firm}, 'clientId', {client})",
                "outbox_event.created_at" to "timestamptz '2020-01-02 08:00+00'",
            )
    }
}
