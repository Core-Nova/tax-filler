package bg.taxfiller.filing

import bg.taxfiller.filing.model.CaseStatus
import bg.taxfiller.filing.model.HistoryKind
import bg.taxfiller.security.Scopes
import com.fasterxml.jackson.databind.JsonNode
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.collections.shouldContainExactlyInAnyOrder
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.http.MediaType
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.ResultActionsDsl
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post
import org.springframework.test.web.servlet.put
import java.util.UUID

/**
 * PV19: the timeline of a case (no names, no values), two versions compared (answers and form rows) and the answers of
 * an earlier version restored as a new version through the ordinary version bump.
 */
@SpringBootTest(properties = ["taxfiller.filing.consumer-enabled=false"])
@AutoConfigureMockMvc
@Import(FilingTestBeans::class)
class CaseVersionTest : StatusTestBase() {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { FilingTestDatabase.url }
            registry.add("spring.flyway.default-schema") { FilingTestDatabase.schema }
        }
    }

    private val writer = arrayOf(Scopes.CASE_READ, Scopes.CASE_WRITE)

    private fun answer(
        caseId: UUID,
        key: String,
        value: String,
        auth: String,
    ) = mvc
        .put("/v1/cases/$caseId/answers/$key") {
            header("Authorization", auth)
            contentType = MediaType.APPLICATION_JSON
            content = """{"value":"$value"}"""
        }.andExpect { status { isOk() } }

    private fun body(result: ResultActionsDsl): JsonNode = json.readTree(result.andReturn().response.contentAsString)

    private fun history(
        caseId: UUID,
        auth: String,
    ) = mvc.get("/v1/cases/$caseId/history") { header("Authorization", auth) }

    private fun compare(
        caseId: UUID,
        from: Int,
        to: Int,
        auth: String,
    ) = mvc.get("/v1/cases/$caseId/versions/$from/compare/$to") { header("Authorization", auth) }

    private fun restore(
        caseId: UUID,
        version: Int?,
        auth: String,
        ifMatch: Int? = null,
    ) = mvc.post("/v1/cases/$caseId/restore") {
        header("Authorization", auth)
        ifMatch?.let { header("If-Match", "\"$it\"") }
        contentType = MediaType.APPLICATION_JSON
        content = if (version == null) "{}" else """{"version":$version}"""
    }

    private fun computation(
        caseId: UUID,
        auth: String,
    ) = mvc.get("/v1/cases/$caseId/computation") { header("Authorization", auth) }.andExpect { status { isOk() } }

    @Test
    fun `the timeline names kinds, versions and roles, never a value, and a delegate may read it`() {
        val owner = user()
        val auth = bearer(owner)
        val case = newCase(owner)
        answer(case.id, "Q1", "a", auth)
        answer(case.id, "Q2", "Zz-private-answer", auth)
        val accountant = accountant()
        answer(case.id, "Q3", "Yy-other-answer", delegated(owner, accountant, *writer))

        val res = history(case.id, auth).andExpect { status { isOk() } }.andExpect { header { string("Cache-Control", "no-store") } }
        val raw = res.andReturn().response.contentAsString
        listOf("Zz-private-answer", "Yy-other-answer", owner, accountant).forEach { raw shouldNotContain it }
        val timeline = json.readTree(raw)
        timeline["caseVersion"].asInt() shouldBe 3
        timeline["complete"].asBoolean() shouldBe true
        timeline["entries"].map { it["kind"].asText() } shouldContainExactly listOf("answer_set", "answer_set", "answer_set")
        timeline["entries"].map { it["actorRole"].asText() } shouldContainExactly listOf("owner", "owner", "delegate")
        timeline["entries"].map { it["subject"].asText() } shouldContainExactly listOf("Q1", "Q2", "Q3")
        timeline["entries"].map { it["caseVersion"].asInt() } shouldContainExactly listOf(1, 2, 3)

        history(case.id, delegated(owner, accountant(), Scopes.CASE_READ)).andExpect { status { isOk() } }
        history(case.id, bearer(user())).andExpect { status { isNotFound() } }
    }

    @Test
    fun `a status change shows both statuses on the timeline`() {
        val owner = user()
        val case = completeCase(owner)
        transition(case.id, bearer(owner), "ready_for_review").andExpect { status { isOk() } }

        val status = body(history(case.id, bearer(owner))).get("entries").last { it["kind"].asText() == "status_changed" }
        status["statusFrom"].asText() shouldBe "in_progress"
        status["statusTo"].asText() shouldBe "ready_for_review"
    }

    @Test
    fun `two versions compare by answer and, where both were computed, by form row`() {
        val owner = user()
        val auth = bearer(owner)
        val case = newCase(owner)
        answer(case.id, "Q1", "a", auth)
        computation(case.id, auth)
        answer(case.id, "Q3", "first", auth)
        answer(case.id, "Q3", "second", auth)
        computation(case.id, auth)

        val both = body(compare(case.id, 1, 3, auth).andExpect { status { isOk() } })
        both["answers"].single().let {
            it["key"].asText() shouldBe "Q3"
            it["change"].asText() shouldBe "added"
            it["after"].asText() shouldBe "second"
        }
        both["formRows"].single().let {
            it["code"].asText() shouldBe "main.answers"
            it["change"].asText() shouldBe "changed"
            it["before"].asText() shouldBe "1"
            it["after"].asText() shouldBe "2"
            it["label"]["en"].asText() shouldBe "Answers"
        }
        both["versionsWithoutComputation"].size() shouldBe 0

        val backwards = body(compare(case.id, 3, 0, auth))
        backwards["answers"].map { it["key"].asText() to it["change"].asText() } shouldContainExactly
            listOf("Q1" to "removed", "Q3" to "removed")
        backwards["formRows"] shouldBe null
        backwards["versionsWithoutComputation"].map { it.asInt() } shouldContainExactly listOf(0)
        body(compare(case.id, 2, 3, auth))["answers"].single()["change"].asText() shouldBe "changed"

        compare(case.id, 0, 4, auth)
            .andExpect { status { isNotFound() } }
            .andExpect { jsonPath("$.code") { value("version_not_found") } }
        compare(case.id, -1, 1, auth).andExpect { status { isNotFound() } }
    }

    @Test
    fun `a delegate's comparison is announced as a read of answers and computation, the owner's is not`() {
        val owner = user()
        val auth = bearer(owner)
        val case = newCase(owner)
        answer(case.id, "Q1", "a", auth)
        computation(case.id, auth)
        compare(case.id, 1, 1, auth).andExpect { status { isOk() } }
        outbox("case.data_accessed", case.id).size shouldBe 0

        compare(case.id, 0, 1, delegated(owner, accountant(), Scopes.CASE_READ)).andExpect { status { isOk() } }
        outbox("case.data_accessed", case.id).map { it["category"].asText() } shouldContainExactly listOf("answers")
        compare(case.id, 1, 1, delegated(owner, accountant(), Scopes.CASE_READ)).andExpect { status { isOk() } }
        outbox("case.data_accessed", case.id).map { it["category"].asText() } shouldContainExactlyInAnyOrder
            listOf("answers", "answers", "computation")
    }

    @Test
    fun `restore applies an earlier version's answers as one new version and keeps the history append-only`() {
        val owner = user()
        val auth = bearer(owner)
        val case = newCase(owner)
        answer(case.id, "Q1", "a", auth)
        answer(case.id, "Q2", "x", auth)
        answer(case.id, "Q1", "b", auth)
        // the interview marks Q2 obsolete at version 3
        cases.obsoleteAnswerKeys(case.id) shouldBe setOf("Q2")
        val before = body(history(case.id, auth))["entries"]

        val restored = body(restore(case.id, 2, auth).andExpect { status { isOk() } })
        restored["fromVersion"].asInt() shouldBe 2
        restored["changed"].asInt() shouldBe 2
        restored["case"]["version"].asInt() shouldBe 4
        cases.answers(case.id) shouldBe mapOf("Q1" to "a", "Q2" to "x")
        cases.obsoleteAnswerKeys(case.id) shouldBe emptySet()

        val after = body(history(case.id, auth))["entries"]
        after.take(before.size()) shouldBe before.toList()
        val added = after.drop(before.size())
        added.map { it["kind"].asText() } shouldContainExactly listOf("version_restored", "answer_set", "answer_set")
        added.all { it["caseVersion"].asInt() == 4 && it["actorRole"].asText() == "owner" } shouldBe true
        added.first()["subject"].asText() shouldBe "2"
        after.map { it["seq"].asInt() } shouldContainExactly (1..after.size()).toList()

        restore(case.id, 2, auth)
            .andExpect { status { isConflict() } }
            .andExpect { jsonPath("$.code") { value("nothing_to_restore") } }
        body(restore(case.id, 0, auth).andExpect { status { isOk() } })["changed"].asInt() shouldBe 2
        cases.answers(case.id) shouldBe emptyMap()
        cases.obsoleteAnswerKeys(case.id) shouldBe setOf("Q1", "Q2")
        body(compare(case.id, 2, 5, auth))["answers"].size() shouldBe 2
    }

    @Test
    fun `restoring drops an approved return to in_progress and clears who prepared and approved it`() {
        val owner = user()
        val case = completeCase(owner)
        answer(case.id, "Q1", "a", bearer(owner))
        val accountant = accountant()
        val preparer = arrayOf(Scopes.CASE_READ, Scopes.CASE_WRITE, Scopes.FILING_PREPARE)
        transition(case.id, bearer(owner), "ready_for_review").andExpect { status { isOk() } }
        transition(case.id, delegated(owner, accountant, *preparer), "awaiting_client_approval").andExpect { status { isOk() } }
        transition(case.id, bearer(owner), "approved").andExpect { status { isOk() } }
        val version = version(case.id)

        restore(case.id, version - 1, delegated(owner, accountant, *writer)).andExpect { status { isOk() } }

        val now = cases.find(case.id)!!
        now.status shouldBe "in_progress"
        now.prepared shouldBe null
        now.approval shouldBe null
        now.version shouldBe version + 1
        val added = body(history(case.id, bearer(owner)))["entries"].filter { it["caseVersion"]?.asInt() == version + 1 }
        added.map { it["kind"].asText() } shouldContainExactly listOf("status_changed", "version_restored", "answer_obsoleted")
        added.all { it["actorRole"].asText() == "delegate" } shouldBe true
        cases.answers(case.id).containsKey("Q1") shouldBe false
    }

    @Test
    fun `restore is refused without write access, on a locked case, on a stale version and for a bad version`() {
        val owner = user()
        val auth = bearer(owner)
        val case = newCase(owner)
        answer(case.id, "Q1", "a", auth)
        answer(case.id, "Q1", "b", auth)

        restore(case.id, 1, delegated(owner, accountant(), Scopes.CASE_READ)).andExpect { status { isForbidden() } }
        restore(case.id, 1, bearer(user())).andExpect { status { isNotFound() } }
        restore(case.id, 1, auth, ifMatch = 1)
            .andExpect { status { isConflict() } }
            .andExpect { jsonPath("$.code") { value("case_changed") } }
        restore(case.id, 2, auth).andExpect { status { isNotFound() } }
        restore(case.id, null, auth).andExpect { status { isBadRequest() } }
        setStatus(case.id, CaseStatus.FILED)
        restore(case.id, 1, auth)
            .andExpect { status { isForbidden() } }
            .andExpect { jsonPath("$.code") { value("case_locked") } }
        version(case.id) shouldBe 2
        cases.answers(case.id) shouldBe mapOf("Q1" to "b")
    }

    @Test
    fun `answers stored before the history existed make it incomplete, and restore is refused`() {
        val owner = user()
        val auth = bearer(owner)
        val case = newCase(owner)
        answer(case.id, "Q1", "a", auth)
        // an answer from before PV18: stored without a history entry
        jdbc
            .sql("insert into answer (case_id, question_key, value, answered_by) values (?, 'Q3', '\"old\"'::jsonb, ?)")
            .params(case.id, UUID.fromString(owner))
            .update()

        body(history(case.id, auth))["complete"].asBoolean() shouldBe false
        body(compare(case.id, 0, 1, auth))["complete"].asBoolean() shouldBe false
        restore(case.id, 0, auth)
            .andExpect { status { isConflict() } }
            .andExpect { jsonPath("$.code") { value("history_incomplete") } }
    }

    @Test
    fun `entries written outside a request are recorded as system`() {
        val case = newCase(user())
        cases.saveAnswer(case.id, "Q1", "a", UUID.randomUUID(), null, null)
        jdbc
            .sql("select actor_role from case_history where case_id = ? and kind = ?")
            .params(case.id, HistoryKind.ANSWER_SET.wire)
            .query(String::class.java)
            .single() shouldBe "system"
    }
}
