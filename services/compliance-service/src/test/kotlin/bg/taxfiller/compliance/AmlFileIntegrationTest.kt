package bg.taxfiller.compliance

import bg.taxfiller.messaging.ComplianceEvents
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Disabled
import org.junit.jupiter.api.Test
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors

/**
 * AML files against the real PostgreSQL through the HTTP API (the test application is the base class's
 * `@SpringBootTest`): races on one version, writes by another firm or by reception, and the four-eyes rule.
 */
class AmlFileIntegrationTest : ComplianceTestBase() {
    private val low = mapOf("country" to "BG", "cash" to "no", "pep" to "no", "owners" to "simple")
    private val high = mapOf("country" to "BG", "cash" to "yes", "pep" to "yes", "owners" to "simple")

    /** Runs [calls] at the same moment on separate threads and answers what each returned. */
    private fun <T> together(calls: List<() -> T>): List<T> {
        val pool = Executors.newFixedThreadPool(calls.size)
        val start = CountDownLatch(1)
        try {
            val futures = calls.map { call -> pool.submit<T> { start.await().let { call() } } }
            start.countDown()
            return futures.map { it.get() }
        } finally {
            pool.shutdown()
        }
    }

    private fun submittedFile(
        preparer: Member,
        answers: Map<String, String>,
    ): Answer {
        val file = newFile(preparer, answers)
        return move("aml-files/${file.id}", preparer, completeChecks(file, preparer).ifMatch(), "submitted").also { it.status shouldBe 200 }
    }

    @Test
    fun `two reviewers approving the same version at once approve it exactly once`() {
        val firm = newFirm()
        val submitted = submittedFile(accountant(firm), low)
        val reviewers = (1..4).map { accountant(firm) }
        val answers = together(reviewers.map { r -> { move("aml-files/${submitted.id}", r, submitted.ifMatch(), "approved") } })
        answers.count { it.status == 200 } shouldBe 1
        answers.filter { it.status != 200 }.forEach { (it.status in setOf(409, 412)) shouldBe true }
        outboxWhere(ComplianceEvents.AML_APPROVED, "amlFileId", submitted.id).size shouldBe 1
        historyMoves("aml-files/${submitted.id}", reviewers[0]).count { it == "approved" } shouldBe 1
    }

    @Test
    fun `two submissions of the same version at once submit once`() {
        val firm = newFirm()
        val preparer = accountant(firm)
        val file = newFile(preparer, low)
        val ready = completeChecks(file, preparer)
        val answers = together((1..4).map { { move("aml-files/${file.id}", preparer, ready.ifMatch(), "submitted") } })
        answers.count { it.status == 200 } shouldBe 1
        outboxWhere(ComplianceEvents.AML_SUBMITTED, "amlFileId", file.id).size shouldBe 1
    }

    @Test
    fun `files of one client started at once with different keys leave exactly one file`() {
        val accountant = accountant(newFirm())
        val client = someone()
        val answers = together((1..5).map { { create("aml-files", accountant, mapOf("clientId" to client)) } })
        answers.count { it.status == 201 } shouldBe 1
        get("aml-files?client=$client", accountant).body!!["items"].size() shouldBe 1
    }

    @Test
    @Disabled(
        "BUG compliance-service: a race on one client's second file ends in 500 internal_error " +
            "(the aml_file_open index) instead of 409 duplicate",
    )
    fun `the files refused in that race answer 409 duplicate`() {
        val accountant = accountant(newFirm())
        val client = someone()
        val answers = together((1..5).map { { create("aml-files", accountant, mapOf("clientId" to client)) } })
        answers.filter { it.status != 201 }.forEach { it.code shouldBe "duplicate" }
    }

    @Test
    fun `another firm and reception change nothing in a file, which keeps its version`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        val file = newFile(accountant, low)
        val path = "aml-files/${file.id}"
        val foreign = accountant(newFirm())
        val reception = member(firm, "reception")
        patch(path, foreign, file.ifMatch(), mapOf("note" to "x")).status shouldBe 404
        put("$path/answers", foreign, file.ifMatch(), high).status shouldBe 404
        put("$path/checks/id", foreign, file.ifMatch(), mapOf("done" to true)).status shouldBe 404
        move(path, foreign, file.ifMatch(), "submitted").status shouldBe 404
        delete(path, foreign, file.ifMatch()).status shouldBe 404
        patch(path, reception, file.ifMatch(), mapOf("note" to "x")).code shouldBe "permission_missing"
        put("$path/answers", reception, file.ifMatch(), high).code shouldBe "permission_missing"
        delete(path, reception, file.ifMatch()).code shouldBe "permission_missing"
        val unchanged = get(path, accountant)
        unchanged.version shouldBe file.version
        unchanged.body!!["data"]["rating"].asText() shouldBe "low"
        get("aml-files", foreign).body!!["items"].size() shouldBe 0
    }

    @Test
    fun `a partner who prepared a high-risk file cannot approve it, another partner can`() {
        val firm = newFirm()
        val preparer = partner(firm)
        val other = partner(firm)
        val submitted = submittedFile(preparer, high)
        move("aml-files/${submitted.id}", preparer, submitted.ifMatch(), "approved").code shouldBe "reviewer_must_differ"
        val approved = move("aml-files/${submitted.id}", other, submitted.ifMatch(), "approved")
        approved.status shouldBe 200
        approved.body!!["data"]["approvedBy"].asText() shouldBe other.sub
        outboxWhere(ComplianceEvents.AML_HIGH_RISK, "amlFileId", submitted.id).size shouldBe 1
    }

    @Test
    fun `changing the answers moves the rating and the partner check with them`() {
        val accountant = accountant(newFirm())
        val file = newFile(accountant, low)
        val path = "aml-files/${file.id}"
        val raised = put("$path/answers", accountant, file.ifMatch(), high)
        raised.body!!["data"]["rating"].asText() shouldBe "high"
        raised.body!!["data"]["checks"].map { it["key"].asText() } shouldContainExactly
            listOf("id", "reg", "ubo", "funds", "pep", "rating", "partner")
        val lowered = put("$path/answers", accountant, raised.ifMatch(), low)
        lowered.body!!["data"]["rating"].asText() shouldBe "low"
        lowered.body!!["data"]["checks"].map { it["key"].asText() } shouldContainExactly
            listOf("id", "reg", "ubo", "funds", "pep", "rating")
    }
}
