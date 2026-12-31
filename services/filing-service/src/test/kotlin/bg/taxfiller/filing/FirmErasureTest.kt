package bg.taxfiller.filing

import bg.taxfiller.common.ErasedScope
import bg.taxfiller.filing.event.PortalAccessChangedListener
import bg.taxfiller.filing.model.TaxCase
import bg.taxfiller.filing.repository.FilingErasure
import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.FirmClientDeleted
import bg.taxfiller.messaging.FirmDeleted
import bg.taxfiller.messaging.FirmErasureAnswered
import bg.taxfiller.messaging.FirmErasureCompleted
import bg.taxfiller.messaging.FirmErasureEvents
import bg.taxfiller.messaging.FirmErasureRequested
import bg.taxfiller.records.erasure.ErasureBeans
import bg.taxfiller.records.erasure.ErasureCoverage
import bg.taxfiller.records.erasure.ErasureScenario
import bg.taxfiller.records.erasure.FirmErasureListener
import bg.taxfiller.records.erasure.ScopeErasureService
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.collections.shouldContainExactlyInAnyOrder
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.support.TransactionTemplate
import java.time.Instant
import java.util.UUID

/**
 * V48 (ADR 0007): the deletion of a firm and of a client group. The returns the firm's workspace held go with everything of
 * them and are announced one by one; a person's own return stays hers. A table added later fails the first test until
 * [FilingErasure] says what happens to it.
 */
@SpringBootTest(properties = ["taxfiller.filing.consumer-enabled=false"])
@AutoConfigureMockMvc
@Import(FilingTestBeans::class)
class FirmErasureTest : StatusTestBase() {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { FilingTestDatabase.url }
            registry.add("spring.flyway.default-schema") { FilingTestDatabase.schema }
        }

        private val AT: Instant = Instant.parse("2026-12-31T10:00:00Z")
        private val SEEDS =
            mapOf(
                "outbox_event.payload" to "jsonb_build_object('firmId', {firm}, 'clientId', {client})",
                "outbox_event.created_at" to "timestamptz '2020-01-02 08:00+00'",
                "outbox_event.published_at" to "timestamptz '2020-01-02 08:00+00'",
            )
    }

    @Autowired lateinit var listener: FirmErasureListener

    @Autowired lateinit var erasure: ScopeErasureService

    @Autowired lateinit var portal: PortalAccessChangedListener

    @Autowired lateinit var transactions: PlatformTransactionManager

    private val firm = UUID.randomUUID()
    private val client = UUID.randomUUID()

    private val coverage by lazy { ErasureCoverage(jdbc, TransactionTemplate(transactions), FilingErasure.PLAN, SEEDS) }
    private val scenario by lazy { ErasureScenario(coverage, ErasureBeans(listener, erasure, jdbc, json)) }

    private fun send(
        subject: String,
        payload: Any,
    ) = listener.onEvent(Event(subject, json.writeValueAsBytes(payload), UUID.randomUUID().toString(), 1))

    private fun firmGoes(vararg taxpayers: UUID): FirmErasureCompleted {
        val request = UUID.randomUUID()
        send(FirmErasureEvents.FIRM_DELETED, FirmDeleted(UUID.randomUUID(), AT, firm, request, 1, taxpayers.toList()))
        while (erasure.runDue()) Unit
        return confirmation(request)
    }

    private fun clientGoes(): FirmErasureCompleted {
        val request = UUID.randomUUID()
        send(FirmErasureEvents.CLIENT_DELETED, FirmClientDeleted(UUID.randomUUID(), AT, firm, request, client, 1))
        while (erasure.runDue()) Unit
        return confirmation(request)
    }

    private fun confirmation(request: UUID): FirmErasureCompleted =
        json.readValue(
            sent(FirmErasureEvents.COMPLETED, "requestId", request).single(),
            FirmErasureCompleted::class.java,
        )

    private fun sent(
        subject: String,
        field: String,
        value: UUID,
    ): List<String> =
        jdbc
            .sql("select payload::text from outbox_event where subject = ? and payload ->> ? = ?")
            .params(subject, field, value.toString())
            .query(String::class.java)
            .list()

    /** A return of a taxpayer of its own, with an answer and details, held by [workspace] when given. */
    private fun held(workspace: UUID?): TaxCase {
        val owner = UUID.randomUUID().toString()
        val case = newCase(owner)
        putAnswer(case.id, bearer(owner)).andExpect { status { isOk() } }
        putDetails(case.id, bearer(owner)).andExpect { status { isOk() } }
        if (workspace != null) jdbc.sql("update tax_case set workspace_id = ? where id = ?").params(workspace, case.id).update()
        return case
    }

    /** She fills her own return in for the firm. */
    private fun forFirm(): TaxCase =
        held(null).also {
            jdbc.sql("update tax_case set firm_id = ?, firm_client_id = ? where id = ?").params(firm, client, it.id).update()
        }

    private fun row(case: TaxCase): Map<String, Any?>? =
        jdbc
            .sql("select workspace_id, firm_id, firm_client_id from tax_case where id = ?")
            .param(case.id)
            .query()
            .listOfRows()
            .singleOrNull()

    private fun count(
        table: String,
        case: TaxCase,
    ): Int =
        jdbc
            .sql("select count(*) from $table where case_id = ?")
            .param(case.id)
            .query(Int::class.java)
            .single()

    @Test
    fun `every table has a rule, and every table of a firm refuses rows of a deleted one`() {
        coverage.problems() shouldBe emptyList()
    }

    @Test
    fun `the tables of a firm are emptied of the scope and of nothing else, and nothing comes back`() {
        scenario.clientGroup() shouldBe emptyList()
        scenario.firm() shouldBe emptyList()
    }

    @Test
    fun `the returns the workspace held go with everything of them and are announced one by one`() {
        val (first, second) = held(firm) to held(firm)
        jdbc.sql("update tax_case set status = 'filed' where id = ?").param(second.id).update()
        val elsewhere = held(UUID.randomUUID())
        val own = held(null)
        val done = firmGoes(first.taxpayerId, second.taxpayerId)

        done.deleted["tax_case"] shouldBe 2L
        listOf(first, second).forEach { case ->
            row(case) shouldBe null
            listOf("answer", "taxpayer_details", "case_history").forEach { count(it, case) shouldBe 0 }
            sent("case.deleted", "caseId", case.id).size shouldBe 1
            jdbc
                .sql("select shredded_at is not null from taxpayer_data_key where taxpayer_id = ?")
                .param(case.taxpayerId)
                .query(Boolean::class.java)
                .single() shouldBe true
        }
        listOf(elsewhere, own).forEach { case ->
            count("answer", case) shouldBe 1
            sent("case.deleted", "caseId", case.id) shouldBe emptyList()
        }
    }

    @Test
    fun `a return whose taxpayer identity did not name is a person's own and only leaves the workspace`() {
        val claimed = held(firm)
        firmGoes()
        row(claimed) shouldBe mapOf("workspace_id" to null, "firm_id" to null, "firm_client_id" to null)
        count("answer", claimed) shouldBe 1
        sent("case.deleted", "caseId", claimed.id) shouldBe emptyList()
    }

    @Test
    fun `a taxpayer named by mistake keeps a return that is not in the workspace`() {
        val own = held(null)
        firmGoes(own.taxpayerId).deleted["tax_case"] shouldBe null
        count("answer", own) shouldBe 1
        jdbc
            .sql("select count(*) from taxpayer_data_key where taxpayer_id = ? and shredded_at is not null")
            .param(own.taxpayerId)
            .query(Int::class.java)
            .single() shouldBe 0
    }

    @Test
    fun `her own return loses the firm with the client group and with the firm, and she goes on with it`() {
        val case = forFirm()
        val other = forFirm()
        jdbc.sql("update tax_case set firm_client_id = ? where id = ?").params(UUID.randomUUID(), other.id).update()
        clientGoes()
        row(case) shouldBe mapOf("workspace_id" to null, "firm_id" to null, "firm_client_id" to null)
        row(other)!!["firm_id"] shouldBe firm
        putAnswer(case.id, bearer(case.taxpayerId.toString()), "a").andExpect { status { isOk() } }

        firmGoes()
        row(other)!!["firm_id"] shouldBe null
        count("answer", other) shouldBe 1
    }

    @Test
    fun `nothing here stands against it, and a late portal access or a new return is refused`() {
        val request = UUID.randomUUID()
        send(FirmErasureEvents.REQUESTED, FirmErasureRequested(UUID.randomUUID(), AT, firm, request, null, 2))
        val answer = json.readValue(sent(FirmErasureEvents.ANSWERED, "requestId", request).single(), FirmErasureAnswered::class.java)
        (answer.round to answer.reasons) shouldBe (2 to emptyList())

        firmGoes()
        val access =
            mapOf(
                "portalAccessId" to UUID.randomUUID(),
                "firmId" to firm,
                "clientId" to client,
                "accountId" to UUID.randomUUID(),
                "active" to true,
                "occurredAt" to "2027-01-10T10:00:00Z",
            )
        val late =
            listOf<() -> Unit>(
                { portal.onEvent(Event("practice.portal.access_changed.v1", json.writeValueAsBytes(access), "late", 1)) },
                { insert("workspace_id", firm) },
                { insert("firm_id, firm_client_id", firm, client) },
            )
        late.map { ErasedScope.causes(shouldThrow<Exception> { it() }) } shouldContainExactlyInAnyOrder List(late.size) { true }
        insert("workspace_id", UUID.randomUUID())
    }

    private fun insert(
        columns: String,
        vararg values: UUID,
    ) {
        jdbc
            .sql(
                "insert into tax_case (id, taxpayer_id, country, tax_year, currency, $columns) " +
                    "values (gen_random_uuid(), gen_random_uuid(), 'BG', 2026, 'EUR', ${values.joinToString { "?" }})",
            ).params(*values)
            .update()
    }
}
