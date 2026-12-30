package bg.taxfiller.filing

import bg.taxfiller.filing.contract.EventSchemaAssert
import bg.taxfiller.filing.event.ConsentDecidedListener
import bg.taxfiller.filing.model.TaxCase
import bg.taxfiller.filing.service.ProposalIntake
import bg.taxfiller.messaging.Event
import com.fasterxml.jackson.databind.JsonNode
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldHaveSize
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.ValueSource
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import java.time.Instant
import java.util.UUID

/**
 * What a withdrawn `health_data` consent deletes per status (Art. 7(3), 17(1)(b) GDPR): every own return that was never
 * filed is cleaned, an abandoned one too, and announced with `case.health_data_erased`, from which submission-service
 * deletes the prepared copies and document-service the papers that prove a disability. A filed return and one a
 * workspace holds stay as they are and are not announced. The stand-in engine's Q2 plays the health question and
 * `test_disability_paper` a marked document type ([HealthMarksWithQ2]).
 */
@SpringBootTest(
    properties = [
        "taxfiller.filing.consumer-enabled=false",
        "taxfiller.filing.flags.enabled=consent.health_data",
    ],
)
@AutoConfigureMockMvc
@Import(FilingTestBeans::class, HealthMarksWithQ2::class)
class HealthDataWithdrawalTest : CaseApiTestBase() {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) = registerDatabase(registry)

        val T0: Instant = Instant.parse("2027-01-10T08:00:00Z")
        const val HEALTH_PAPER = "test_disability_paper"
    }

    @Autowired lateinit var listener: ConsentDecidedListener

    @Autowired lateinit var intake: ProposalIntake

    private fun decide(
        userId: String,
        decision: String,
        at: Instant = T0,
    ) {
        val body =
            mapOf(
                "eventId" to UUID.randomUUID(),
                "occurredAt" to at.toString(),
                "userId" to userId,
                "purpose" to "health_data",
                "version" to "1",
                "decision" to decision,
            )
        listener.onEvent(Event("user.consent_decided", json.writeValueAsBytes(body), UUID.randomUUID().toString(), 1))
    }

    private fun withdraw(userId: String) = decide(userId, "withdrawn", T0.plusSeconds(60))

    /** An own case with a health answer and a stored computation. */
    private fun caseWithHealthAnswer(owner: String): TaxCase {
        val case = newCase(owner)
        decide(owner, "given")
        putAnswer(case.id, bearer(owner), "Q1", "a").andExpect { status { isOk() } }
        putAnswer(case.id, bearer(owner), "Q2", "yes").andExpect { status { isOk() } }
        getJson("/v1/cases/${case.id}/computation", bearer(owner)).andExpect { status { isOk() } }
        return case
    }

    private fun setStatus(
        case: TaxCase,
        status: String,
    ) = jdbc.sql("update tax_case set status = ? where id = ?").params(status, case.id).update()

    private fun status(case: TaxCase): String = cases.find(case.id)!!.status

    private fun computations(case: TaxCase): Int = count("select count(*) from computation where case_id = ?", case.id)

    private fun count(
        sql: String,
        vararg params: Any,
    ): Int =
        jdbc
            .sql(sql)
            .params(params.toList())
            .query(Int::class.java)
            .single()

    private fun erasedEvents(case: TaxCase): List<JsonNode> =
        jdbc
            .sql("select payload::text from outbox_event where subject = 'case.health_data_erased' and payload->>'caseId' = ?")
            .param(case.id.toString())
            .query(String::class.java)
            .list()
            .onEach { EventSchemaAssert.assertValid("case.health_data_erased", it) }
            .map(json::readTree)

    private fun scanned(
        case: TaxCase,
        docType: String,
    ): UUID {
        val id = UUID.randomUUID()
        val event =
            mapOf(
                "documentId" to id,
                "ownerId" to case.taxpayerId,
                "caseId" to case.id,
                "taxYear" to case.taxYear,
                "docType" to docType,
                "templateSetVersion" to "set-1",
                "fields" to listOf(mapOf("key" to "number", "type" to "text", "value" to "7", "confidence" to 0.9)),
            )
        intake.handle("document.extracted", json.writeValueAsBytes(event))
        return id
    }

    private fun proposals(id: UUID): Int = count("select count(*) from proposal where document_id = ?", id)

    @ParameterizedTest
    @ValueSource(strings = ["in_progress", "ready_for_review", "prepared", "awaiting_client_approval", "approved"])
    fun `a return still open is cleaned, goes back to in progress and its prepared copies are announced`(status: String) {
        val owner = user()
        val case = caseWithHealthAnswer(owner)
        setStatus(case, status)
        val before = version(case.id)

        withdraw(owner)

        cases.answers(case.id).keys shouldBe setOf("Q1")
        computations(case) shouldBe 0
        status(case) shouldBe "in_progress"
        version(case.id) shouldBe before + 1
        val event = erasedEvents(case).single()
        event["taxpayerId"].asText() shouldBe owner
        event["preparedBefore"].asInt() shouldBe before + 1
        event["documentIds"].map { it.asText() }.shouldBeEmpty()
    }

    @Test
    fun `an abandoned return was never filed and is cleaned too, staying abandoned and unchanged since`() {
        val owner = user()
        val case = caseWithHealthAnswer(owner)
        setStatus(case, "abandoned")
        val before = version(case.id)
        val changedAt = "select extract(epoch from updated_at)::bigint from tax_case where id = ?"
        jdbc.sql("update tax_case set updated_at = '2026-01-02T03:04:05Z' where id = ?").param(case.id).update()
        val updated = count(changedAt, case.id)

        withdraw(owner)

        cases.answers(case.id).keys shouldBe setOf("Q1")
        computations(case) shouldBe 0
        count("select count(*) from case_history where case_id = ? and subject = 'Q2'", case.id) shouldBe 0
        status(case) shouldBe "abandoned"
        version(case.id) shouldBe before + 1
        // the draft purge counts from the person's last change: a deletion must not keep the draft longer
        count(changedAt, case.id) shouldBe updated
        erasedEvents(case).single()["preparedBefore"].asInt() shouldBe before + 1
    }

    @ParameterizedTest
    @ValueSource(strings = ["filing", "filed", "closed"])
    fun `a return on its way to the tax office or filed stays as it is and is not announced`(status: String) {
        val owner = user()
        val case = caseWithHealthAnswer(owner)
        setStatus(case, status)
        val before = version(case.id)

        withdraw(owner)

        cases.answers(case.id)["Q2"] shouldBe "yes"
        computations(case) shouldBe 1
        version(case.id) shouldBe before
        status(case) shouldBe status
        erasedEvents(case).shouldBeEmpty()
    }

    @Test
    fun `a return a workspace holds stays as it is, whatever its status`() {
        val owner = user()
        val case = caseWithHealthAnswer(owner)
        jdbc
            .sql("update tax_case set workspace_id = ?, status = 'abandoned' where id = ?")
            .params(UUID.randomUUID(), case.id)
            .update()
        withdraw(owner)
        cases.answers(case.id)["Q2"] shouldBe "yes"
        erasedEvents(case).shouldBeEmpty()
    }

    @Test
    fun `a return without health data keeps its status, computation and prepared copies`() {
        val owner = user()
        val case = newCase(owner)
        putAnswer(case.id, bearer(owner), "Q1", "a").andExpect { status { isOk() } }
        getJson("/v1/cases/${case.id}/computation", bearer(owner)).andExpect { status { isOk() } }
        setStatus(case, "approved")
        val before = version(case.id)

        withdraw(owner)

        status(case) shouldBe "approved"
        version(case.id) shouldBe before
        computations(case) shouldBe 1
        // announced for the papers document-service may hold; no prepared copy is named
        erasedEvents(case).single().has("preparedBefore") shouldBe false
    }

    @Test
    fun `an answer taken back earlier leaves only old versions to delete, the present one stays prepared`() {
        val owner = user()
        val case = caseWithHealthAnswer(owner)
        jdbc.sql("delete from answer where case_id = ? and question_key = 'Q2'").param(case.id).update()
        cases.saveAnswer(case.id, "Q1", "b", UUID.fromString(owner), null)
        getJson("/v1/cases/${case.id}/computation", bearer(owner)).andExpect { status { isOk() } }
        setStatus(case, "prepared")
        val before = version(case.id)
        computations(case) shouldBe 2

        withdraw(owner)

        status(case) shouldBe "prepared"
        version(case.id) shouldBe before
        computations(case) shouldBe 1
        erasedEvents(case).single()["preparedBefore"].asInt() shouldBe before
    }

    @Test
    fun `documents of a marked type go with their values and history, a document the person moved elsewhere stays`() {
        val owner = user()
        val case = newCase(owner)
        val read = scanned(case, HEALTH_PAPER)
        val placed = scanned(case, "other")
        val moved = scanned(case, HEALTH_PAPER)
        val kept = scanned(case, "sb_45_1")
        jdbc.sql("update proposal set placed_type = ? where document_id = ?").params(HEALTH_PAPER, placed).update()
        jdbc.sql("update proposal set placed_type = 'invoice' where document_id = ?").param(moved).update()
        jdbc
            .sql(
                """
                insert into item (id, case_id, document_id, doc_type, field_key, value, source, confirmed_by)
                values (?, ?, ?, ?, 'number', '"7"'::jsonb, 'typed', ?)
                """.trimIndent(),
            ).params(UUID.randomUUID(), case.id, read, HEALTH_PAPER, UUID.fromString(owner))
            .update()
        jdbc
            .sql(
                """
                insert into case_history (id, case_id, seq, kind, subject, actor_id, occurred_at)
                values (?, ?, 900, 'document_confirmed', ?, ?, now())
                """.trimIndent(),
            ).params(UUID.randomUUID(), case.id, "$HEALTH_PAPER:$read", UUID.fromString(owner))
            .update()

        withdraw(owner)

        listOf(read, placed).forEach { proposals(it) shouldBe 0 }
        listOf(moved, kept).forEach { proposals(it) shouldBe 1 }
        count("select count(*) from item where case_id = ?", case.id) shouldBe 0
        count("select count(*) from case_history where case_id = ? and subject like ?", case.id, "$HEALTH_PAPER:%") shouldBe 0
        val event = erasedEvents(case).single()
        event["documentIds"].map { UUID.fromString(it.asText()) }.toSet() shouldBe setOf(read, placed)
        event.toString().contains(HEALTH_PAPER) shouldBe false
    }

    @Test
    fun `a document once confirmed under a marked type and then corrected stays, only its history goes`() {
        val owner = user()
        val case = newCase(owner)
        val corrected = scanned(case, "sb_45_1")
        jdbc
            .sql(
                """
                insert into case_history (id, case_id, seq, kind, subject, actor_id, occurred_at)
                values (?, ?, 900, 'document_confirmed', ?, ?, now())
                """.trimIndent(),
            ).params(UUID.randomUUID(), case.id, "$HEALTH_PAPER:$corrected", UUID.fromString(owner))
            .update()
        val before = version(case.id)

        withdraw(owner)

        proposals(corrected) shouldBe 1
        version(case.id) shouldBe before
        count("select count(*) from case_history where case_id = ? and kind = 'document_confirmed'", case.id) shouldBe 0
        val event = erasedEvents(case).single()
        event["documentIds"].map { it.asText() }.shouldBeEmpty()
        event["preparedBefore"].asInt() shouldBe before
    }

    @Test
    fun `a redelivered withdrawal changes nothing more and names no new version`() {
        val owner = user()
        val case = caseWithHealthAnswer(owner)
        withdraw(owner)
        val after = version(case.id)
        withdraw(owner)
        version(case.id) shouldBe after
        val events = erasedEvents(case)
        events shouldHaveSize 2
        events.count { it.has("preparedBefore") } shouldBe 1
    }
}
