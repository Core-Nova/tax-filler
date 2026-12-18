package bg.taxfiller.engine

import bg.taxfiller.engine.rules.Interview
import bg.taxfiller.engine.rules.PackPaths
import bg.taxfiller.engine.rules.PackVersions
import bg.taxfiller.engine.rules.RulePack
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import org.junit.jupiter.api.Test

/** Two synthetic pack versions of one year (QX04); no production pack is copied. */
class PackVersionsTest {
    private fun pack(name: String) = RulePack.parse(javaClass.getResourceAsStream("/packs/$name.yaml")!!)

    private val v1 = pack("v1")
    private val v2 = pack("v2")

    @Test
    fun `versions sort by their numeric parts`() {
        PackVersions.compareVersions("2026.0.10", "2026.0.4") shouldBe 1
        PackVersions.compareVersions("2026.0.4", "2026.0.4") shouldBe 0
        PackVersions.compareVersions("2026.0", "2026.0.1") shouldBe -1
    }

    @Test
    fun `a reworded question keeps its key and its stored answer`() {
        val answers = mapOf("A1" to "yes", "A2" to "100.00")
        val old = Interview(v1).next(answers)
        val new = Interview(v2).next(answers)
        old.question!!.key shouldBe "A3"
        new.question!!.key shouldBe "A4"
        new.progress.answered shouldBe 2
        new.packVersion shouldBe "2031.0.2"
        v2
            .question("A2")!!
            .text.byLanguage
            .getValue("en") shouldBe "What amount?"
        v1
            .question("A2")!!
            .text.byLanguage
            .getValue("en") shouldBe "How much?"
    }

    @Test
    fun `a new question is asked next and earlier answers stay`() {
        val step = Interview(v2).next(mapOf("A1" to "no", "A2" to "5.50", "A3" to "old note"))
        step.question!!.key shouldBe "A4"
        step.done shouldBe false
        step.progress.total shouldBe 3
        step.progress.answered shouldBe 2
    }

    @Test
    fun `the answer of a removed question is ignored and not reported as obsolete`() {
        val step = Interview(v2).next(mapOf("A1" to "yes", "A2" to "1.00", "A3" to "old note", "A4" to 2))
        step.done shouldBe true
        step.obsolete.shouldBeEmpty()
        step.progress.answered shouldBe 3
    }

    @Test
    fun `versions of a year are valid when keys keep their type`() {
        PackVersions.validate(listOf(v2, v1))
    }

    @Test
    fun `a pack that changes the type of a key is rejected`() {
        val v3 = pack("v3_type_change")
        val e = shouldThrow<IllegalArgumentException> { PackVersions.validate(listOf(v1, v2, v3)) }
        e.message!! shouldContain "A2"
        e.message!! shouldContain "new key"
    }

    @Test
    fun `single to multi choice is the one widening allowed, and a stored single option still counts`() {
        val v4 = pack("v4_single_to_multi")
        PackVersions.validate(listOf(v1, v2, v4))
        val interview = Interview(v4)
        // the answer stored under the single-choice version is read as a list of one option
        interview.effective(mapOf("A1" to "yes", "A2" to "1.00"))["A1"] shouldBe listOf("yes")
        val step = interview.next(mapOf("A1" to "yes", "A2" to "1.00"))
        step.done shouldBe true
        step.progress.answered shouldBe 2
        // an option that is not in the list is still refused
        interview.effective(mapOf("A1" to "maybe")).containsKey("A1") shouldBe false
    }

    @Test
    fun `duplicate version ids are rejected`() {
        shouldThrow<IllegalArgumentException> { PackVersions.validate(listOf(v1, v1)) }
    }

    @Test
    fun `the production history of every shipped year is valid`() {
        val current = RulePack.load(PackPaths.of(2026))
        PackVersions.validate(PackVersions.loadHistory(PackPaths.of(2026)) + current)
        PackVersions.versions(PackPaths.of(2026), current).last() shouldBe current.version
        PackVersions.loadHistory(PackPaths.of(2026)).map { it.version }.shouldContainExactly(emptyList())
    }
}
