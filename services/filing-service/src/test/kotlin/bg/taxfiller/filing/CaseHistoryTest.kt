package bg.taxfiller.filing

import bg.taxfiller.filing.model.CaseHistoryEvent
import bg.taxfiller.filing.model.HistoryKind
import bg.taxfiller.filing.service.CaseHistoryService
import bg.taxfiller.jurisdictions.bg.testing.Synthetic
import bg.taxfiller.security.Principal
import bg.taxfiller.security.Role
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.delete
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.put
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.support.TransactionTemplate
import java.time.Duration
import java.time.Instant
import java.util.UUID

/**
 * PV18: every change to a case writes exactly one `case_history` entry in the transaction of the change, the numbers
 * per case have no gaps, and the old and new values are sealed in the table.
 */
@SpringBootTest(properties = ["taxfiller.filing.consumer-enabled=false"])
@AutoConfigureMockMvc
@Import(FilingTestBeans::class)
class CaseHistoryTest : StatusTestBase() {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { FilingTestDatabase.url }
            registry.add("spring.flyway.default-schema") { FilingTestDatabase.schema }
        }
    }

    @Autowired lateinit var historyService: CaseHistoryService

    @Autowired lateinit var transactions: PlatformTransactionManager

    private val person = Synthetic(21).person()

    private fun principalOf(id: String) =
        Principal(id, null, setOf(Role.TAX_USER), emptySet(), emptySet(), null, null, setOf("pwd"), "taxfiller-bff")

    private fun events(
        caseId: UUID,
        ownerId: String,
    ): List<CaseHistoryEvent> = historyService.events(caseId, principalOf(ownerId))

    private fun count(caseId: UUID) =
        jdbc
            .sql("select count(*) from case_history where case_id = ?")
            .param(caseId)
            .query(Int::class.java)
            .single()

    private fun answerBody(
        caseId: UUID,
        key: String,
        value: String,
        auth: String,
    ) = mvc.put("/v1/cases/$caseId/answers/$key") {
        header("Authorization", auth)
        contentType = org.springframework.http.MediaType.APPLICATION_JSON
        content = """{"value":"$value"}"""
    }

    @Test
    fun `an answer set twice and a document and the details each write one event, in order, gap-free`() {
        val owner = user()
        val auth = bearer(owner)
        val case = newCase(owner)
        val actor = UUID.fromString(owner)

        answerBody(case.id, "Q1", "a", auth).andExpect { status { isOk() } }
        answerBody(case.id, "Q1", "b", auth).andExpect { status { isOk() } }
        val doc = UUID.randomUUID()
        manual(auth, case.id, doc, "donation", """{"recipient_class":"low","amount":"10.00"}""").andExpect { status { isOk() } }
        manual(auth, case.id, doc, "donation", """{"recipient_class":"low","amount":"11.00"}""").andExpect { status { isOk() } }
        putDetails(case.id, auth).andExpect { status { isOk() } }
        mvc.delete("/v1/cases/${case.id}/documents/$doc") { header("Authorization", auth) }.andExpect { status { isOk() } }

        val found = events(case.id, owner)
        found.map { it.seq } shouldContainExactly (1..6).toList()
        found.map { it.kind } shouldContainExactly
            listOf(
                HistoryKind.ANSWER_SET,
                HistoryKind.ANSWER_SET,
                HistoryKind.DOCUMENT_CONFIRMED,
                HistoryKind.DOCUMENT_CONFIRMED,
                HistoryKind.DETAILS_CHANGED,
                HistoryKind.DOCUMENT_REMOVED,
            )
        found.all { it.actorId == actor } shouldBe true
        found[0].subject shouldBe "Q1"
        found[0].old shouldBe null
        found[0].new!!.asText() shouldBe "a"
        found[1].old!!.asText() shouldBe "a"
        found[1].new!!.asText() shouldBe "b"
        found[3].old!!["amount"].asText() shouldBe "10.00"
        found[3].new!!["amount"].asText() shouldBe "11.00"
        found[4].new!!["egn"].asText() shouldBe person.egn
        found[5].old!!["amount"].asText() shouldBe "11.00"
        found[5].new shouldBe null
        found.map { it.caseVersion } shouldContainExactly listOf(1, 2, 3, 4, 5, 6)
        found.zipWithNext().all { (a, b) -> !b.occurredAt.isBefore(a.occurredAt) } shouldBe true
        // test-quality: allow-clock occurredAt is stamped by the real clock
        (Duration.between(found.last().occurredAt, Instant.now()).abs() < Duration.ofMinutes(5)) shouldBe true
    }

    @Test
    fun `an answer made obsolete, a status change and a stored computation write one event each`() {
        val owner = user()
        val auth = bearer(owner)
        val case = completeCase(owner)
        val before = count(case.id)

        answerBody(case.id, "Q1", "a", auth).andExpect { status { isOk() } }
        answerBody(case.id, "Q2", "x", auth).andExpect { status { isOk() } }
        answerBody(case.id, "Q1", "b", auth).andExpect { status { isOk() } }
        transition(case.id, auth, "ready_for_review").andExpect { status { isOk() } }
        mvc.get("/v1/cases/${case.id}/computation") { header("Authorization", auth) }.andExpect { status { isOk() } }
        mvc.get("/v1/cases/${case.id}/computation") { header("Authorization", auth) }.andExpect { status { isOk() } }

        val added = events(case.id, owner).drop(before)
        // Q1=a, Q2=x, Q1=b (the engine then drops Q2), the computation the readiness check stored, the move; the second read is served
        added.map { it.kind } shouldContainExactly
            listOf(
                HistoryKind.ANSWER_SET,
                HistoryKind.ANSWER_SET,
                HistoryKind.ANSWER_SET,
                HistoryKind.ANSWER_OBSOLETED,
                HistoryKind.COMPUTATION_STORED,
                HistoryKind.STATUS_CHANGED,
            )
        added.first { it.kind == HistoryKind.ANSWER_OBSOLETED }.apply {
            subject shouldBe "Q2"
            old!!.asText() shouldBe "x"
            new shouldBe null
        }
        added.first { it.kind == HistoryKind.STATUS_CHANGED }.apply {
            old!!.asText() shouldBe "in_progress"
            new!!.asText() shouldBe "ready_for_review"
        }
        events(case.id, owner).map { it.seq } shouldContainExactly (1..count(case.id)).toList()
    }

    @Test
    fun `an automatic drop to in_progress writes a status event next to the answer event`() {
        val owner = user()
        val auth = bearer(owner)
        val case = completeCase(owner)
        transition(case.id, auth, "ready_for_review").andExpect { status { isOk() } }
        val before = count(case.id)

        answerBody(case.id, "Q1", "b", auth).andExpect { status { isOk() } }

        val added = events(case.id, owner).drop(before)
        added.map { it.kind }.toSet() shouldBe setOf(HistoryKind.ANSWER_SET, HistoryKind.STATUS_CHANGED)
        added.size shouldBe 2
    }

    @Test
    fun `a refused or rolled-back change writes no event`() {
        val owner = user()
        val auth = bearer(owner)
        val case = newCase(owner)
        answerBody(case.id, "Q1", "a", auth).andExpect { status { isOk() } }
        val before = count(case.id)

        // stale version: 409 and nothing written
        mvc
            .put("/v1/cases/${case.id}/answers/Q1") {
                header("Authorization", auth)
                header("If-Match", "\"${version(case.id) - 1}\"")
                contentType = org.springframework.http.MediaType.APPLICATION_JSON
                content = """{"value":"b"}"""
            }.andExpect { status { isConflict() } }
        // an answer the engine refuses
        answerBody(case.id, "Q1", "zzz", auth).andExpect { status { isBadRequest() } }
        count(case.id) shouldBe before

        // the event is written, then the surrounding transaction fails: the event goes with it
        runCatching {
            TransactionTemplate(transactions).execute {
                cases.saveAnswer(case.id, "Q3", "x", UUID.fromString(owner), null)
                count(case.id) shouldBe before + 1
                error("fail after the history entry was written")
            }
        }
        count(case.id) shouldBe before
    }

    @Test
    fun `numbers stay gap-free when two cases are changed and one is rolled back in between`() {
        val first = newCase(user())
        val second = newCase(user())
        val actor = UUID.randomUUID()
        cases.saveAnswer(first.id, "Q1", "a", actor, null)
        cases.saveAnswer(second.id, "Q1", "a", actor, null)
        runCatching {
            TransactionTemplate(transactions).execute {
                cases.saveAnswer(first.id, "Q3", "x", actor, null)
                error("roll back")
            }
        }
        cases.saveAnswer(first.id, "Q3", "y", actor, null)

        seqs(first.id) shouldContainExactly listOf(1, 2)
        seqs(second.id) shouldContainExactly listOf(1)
    }

    private fun seqs(caseId: UUID): List<Int> =
        jdbc
            .sql("select seq from case_history where case_id = ? order by seq")
            .param(caseId)
            .query(Int::class.java)
            .list()

    @Test
    fun `personal values are sealed in the table, never in clear`() {
        val owner = user()
        val auth = bearer(owner)
        val case = newCase(owner)
        putDetails(case.id, auth).andExpect { status { isOk() } }

        val raw =
            jdbc
                .sql("select coalesce(old_enc, '') || coalesce(new_enc, '') || coalesce(subject, '') from case_history where case_id = ?")
                .param(case.id)
                .query(String::class.java)
                .list()
                .joinToString()
        listOf(person.egn, person.iban, person.firstName, "Тестова", "Примерград").forEach { raw shouldNotContain it }
        jdbc
            .sql("select count(*) from case_history where case_id = ? and new_enc is not null and new_kid is not null")
            .param(case.id)
            .query(Int::class.java)
            .single() shouldBe 1
        events(case.id, owner).single().new!!["iban"].asText() shouldBe person.iban
    }

    @Test
    fun `an unrelated user and a delegate without the reveal permission cannot read the history`() {
        val owner = user()
        val case = newCase(owner)
        val stranger = principalOf(user())
        runCatching { historyService.events(case.id, stranger) }.isFailure shouldBe true
        val accountant = Principal(owner, UUID.randomUUID().toString(), setOf(Role.TAX_USER), setOf("case:read"), setOf(2026), null, null)
        runCatching { historyService.events(case.id, accountant) }.isFailure shouldBe true
    }
}
