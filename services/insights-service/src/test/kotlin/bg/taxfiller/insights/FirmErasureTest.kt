package bg.taxfiller.insights

import bg.taxfiller.insights.repository.InsightsErasure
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
 * test until [InsightsErasure] says what happens to it and its migration guards it.
 */
class FirmErasureTest : InsightsTestBase() {
    @Autowired lateinit var listener: FirmErasureListener

    @Autowired lateinit var erasure: ScopeErasureService

    private val coverage by lazy { ErasureCoverage(jdbc, tx, InsightsErasure.PLAN, SEEDS) }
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
                "record_activity.kind" to "'created'",
                "job_fact.status" to "'in_progress'",
                "deadline_fact.state" to "'due_soon'",
                "invoice_fact.status" to "'issued'",
                "time_fact.state" to "'submitted'",
                "today_item.kind" to "'aml'",
                "search_doc.doc_type" to "'client'",
                "search_doc.search_vector" to "to_tsvector('simple', 'seed')",
                "feedback_fact.kind" to "'job'",
                "message_fact.direction" to "'in'",
                "projection_time.key" to "{client}",
                "time_entry_fact.client_id" to "null::uuid",
                "time_entry_fact.job_id" to "{job_fact.job_id}",
                "outbox_event.created_at" to "timestamptz '2020-01-02 08:00+00'",
                "outbox_event.payload" to "jsonb_build_object('firmId', {firm}, 'clientId', {client})",
            )
    }
}
