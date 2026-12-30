package bg.taxfiller.engine

import bg.taxfiller.engine.rules.Interview
import bg.taxfiller.engine.rules.PackPaths
import bg.taxfiller.engine.rules.RulePack
import io.kotest.matchers.collections.shouldContain
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.collections.shouldNotContain
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test

/** The block page (`view=block`) of the 2026 interview, split from [InterviewTest]. */
class InterviewPageTest {
    private val interview = Interview(RulePack.load(PackPaths.of(2026)))
    private val noReliefs = INTERVIEW_NO_RELIEFS

    @Test
    fun `no view gives no page and view=block gives the current block with only applicable questions`() {
        val answers = mapOf<String, Any?>("S1" to listOf("rent"), "S2" to "yes", "S3" to "no") + noReliefs
        interview.next(answers).page shouldBe null
        val start = interview.next(answers + mapOf("R1" to "1"), view = "block")
        start.question?.key shouldBe "R2"
        start.page?.block shouldBe "rent"
        // R3 and R4 hang on R2 and R5A on R5: not on the page yet
        start.page
            ?.questions
            ?.map { it.key }
            .orEmpty() shouldContainExactly listOf("R1", "R2", "R5")
    }

    @Test
    fun `a follow-up shows on the page only after the answer that enables it`() {
        val base = mapOf<String, Any?>("S1" to listOf("rent"), "S2" to "yes", "S3" to "no", "R1" to "1") + noReliefs
        val company =
            interview
                .next(base + mapOf("R2" to "company"), view = "block")
                .page!!
                .questions
                .map { it.key }
        company shouldNotContain "R3"
        val individual =
            interview
                .next(base + mapOf("R2" to "individual"), view = "block")
                .page!!
                .questions
                .map { it.key }
        individual shouldContainExactly listOf("R1", "R2", "R3", "R4", "R5")
        val withR5 =
            interview
                .next(base + mapOf("R2" to "individual", "R5" to "yes"), view = "block")
                .page!!
                .questions
                .map { it.key }
        withR5 shouldContain "R5A"
    }

    @Test
    fun `the page never holds questions of other blocks and at in an earlier block returns that block`() {
        val answers =
            mapOf<String, Any?>("S1" to listOf("rent"), "S2" to "yes", "S3" to "no", "R1" to "1", "R2" to "company", "R5" to "yes") +
                noReliefs
        val current = interview.next(answers, view = "block")
        current.page!!.questions.all { it.block == current.question!!.block } shouldBe true
        val earlier = interview.next(answers, at = "S2", view = "block")
        earlier.page!!.block shouldBe "situation"
        earlier.page!!.questions.map { it.key } shouldContainExactly listOf("S1", "S2", "S7")
        earlier.question?.key shouldBe "S2"
    }

    @Test
    fun `the page is absent when the interview is done and an unknown view is ignored`() {
        val all =
            mapOf<String, Any?>("S1" to listOf("rent"), "S2" to "yes", "S3" to "no", "R1" to "1", "R2" to "company", "R5" to "no") +
                noReliefs
        val done = interview.next(all, view = "block")
        done.done shouldBe true
        done.page shouldBe null
        interview.next(emptyMap(), view = "other").page shouldBe null
    }
}
