package bg.taxfiller.jurisdictions.bg.y2026

import bg.taxfiller.jurisdictions.bg.model.Computation
import bg.taxfiller.jurisdictions.bg.model.Relief
import bg.taxfiller.jurisdictions.bg.y2026.Cases.codes
import bg.taxfiller.jurisdictions.bg.y2026.Cases.compute
import bg.taxfiller.jurisdictions.bg.y2026.Cases.employee
import io.kotest.matchers.collections.shouldContain
import io.kotest.matchers.collections.shouldNotContain
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import org.junit.jupiter.api.Test

private fun Computation.relief(key: String): Relief = reliefs.single { it.key == key }

private fun Computation.row(code: String) = formRows.single { it.code == code }.value.toPlainString()

private val FIRST = mapOf("S3" to "yes", "L1" to "no", "L2" to "no")
private val SECOND = mapOf("S3" to "yes", "L1" to "partly", "L2" to "no")

/**
 * The children reliefs split with the other parent (чл. 22в, ал. 4; чл. 22г, ал. 4; Appendix 10 Part VI, VII and IX; 2026
 * handbook fiches II.II.7 and II.II.8). Amounts: one child 3067.75, two 6135.50, a child with a disability 6135.50.
 */
class ChildrenRemainderTest {
    @Test
    fun `a first parent whose base runs out sees the remainder the other parent may use, as in the handbook example`() {
        // base 5000.00, two children 6135.50: 5000.00 reduces the base, 6135.50 - 5000.00 = 1135.50 is left
        val c = compute(employee("5000.00", "500.00", FIRST, mapOf("children.count" to "2")))
        val r = c.relief("children")
        r.claimed.toPlainString() shouldBe "6135.50"
        r.allowed.toPlainString() shouldBe "5000.00"
        r.remainder!!.toPlainString() shouldBe "1135.50"
        r.usedByOther shouldBe null
        c.taxableBase.toPlainString() shouldBe "0.00"
        val warning = c.issues.single { it.code == "relief_remainder_children" }
        warning.text.en shouldContain "1135.50 EUR"
        warning.text.en shouldContain "You use 5000.00 EUR"
        warning.text.bg shouldContain "1135.50 EUR"
        c.row("app10.children.claimed") shouldBe "6135.50"
        c.row("app10.children.allowed") shouldBe "5000.00"
        c.row("app10.children.remainder") shouldBe "1135.50"
        c.row("app10.children.used_by_other").toBigDecimal().signum() shouldBe 0
    }

    @Test
    fun `a first parent with enough base has no remainder and no warning`() {
        val c = compute(employee("20000.00", "2000.00", FIRST, mapOf("children.count" to "2")))
        c.relief("children").remainder shouldBe null
        c.codes() shouldNotContain "relief_remainder_children"
    }

    @Test
    fun `the other parent declares the full amount less what the first parent used`() {
        // two children 6135.50, the first parent used 5000.00: Part VI row 4 = 5000.00, row 5 = 1135.50
        val answers = SECOND + mapOf("L1A" to "5000.00")
        val c = compute(employee("20000.00", "2000.00", answers, mapOf("children.count" to "2")))
        val r = c.relief("children")
        r.usedByOther!!.toPlainString() shouldBe "5000.00"
        r.claimed.toPlainString() shouldBe "1135.50"
        r.allowed.toPlainString() shouldBe "1135.50"
        r.refs shouldContain "answer:L1A"
        c.taxableBase.toPlainString() shouldBe "18864.50"
        c.row("app10.children.used_by_other") shouldBe "5000.00"
        c.row("app10.children.claimed") shouldBe "1135.50"
    }

    @Test
    fun `a parent using a remainder passes nothing back when their own base runs out`() {
        val answers = SECOND + mapOf("L1A" to "1000.00")
        val c = compute(employee("2000.00", "200.00", answers, mapOf("children.count" to "2")))
        c.relief("children").allowed.toPlainString() shouldBe "2000.00"
        c.relief("children").remainder shouldBe null
        c.codes() shouldNotContain "relief_remainder_children"
    }

    @Test
    fun `without the amount the other parent used the relief waits and the answer is asked for`() {
        val c = compute(employee("20000.00", "2000.00", SECOND, mapOf("children.count" to "1")))
        c.reliefs.map { it.key } shouldNotContain "children"
        c.issues.single { it.code == "answer_missing" }.refs shouldBe listOf("answer:L1A")
    }

    @Test
    fun `together the parents never use more than the full amount`() {
        val c = compute(employee("20000.00", "2000.00", SECOND + mapOf("L1A" to "4000.00"), mapOf("children.count" to "1")))
        val r = c.relief("children")
        r.claimed.toPlainString() shouldBe "0.00"
        r.allowed.toPlainString() shouldBe "0.00"
        r.usedByOther!!.toPlainString() shouldBe "3067.75"
        c.issues.single { it.code == "relief_used_by_other_above_full" }.refs shouldBe listOf("answer:L1A")
        c.taxableBase.toPlainString() shouldBe "20000.00"
    }

    @Test
    fun `the relief for a child with a disability has its own remainder after the children relief took part of the base`() {
        // base 8000.00: children (1) 3067.75 in full, 4932.25 left; disability 6135.50 cut to 4932.25, 1203.25 left
        val answers = FIRST + mapOf("L2" to "yes")
        val details = mapOf("children.count" to "1", "children.disabled_count" to "1")
        val c = compute(employee("8000.00", "800.00", answers, details))
        c.relief("children").remainder shouldBe null
        val d = c.relief("children_disabled")
        d.allowed.toPlainString() shouldBe "4932.25"
        d.remainder!!.toPlainString() shouldBe "1203.25"
        val warning = c.issues.single { it.code == "relief_remainder_children_disabled" }
        warning.text.en shouldContain "1203.25 EUR"
        c.row("app10.children_disabled.claimed") shouldBe "6135.50"
        c.row("app10.children_disabled.allowed") shouldBe "4932.25"
    }

    @Test
    fun `the other parent's part of the disability relief is asked separately`() {
        val answers = SECOND + mapOf("L2" to "yes", "L1A" to "0", "L1B" to "4932.25")
        val details = mapOf("children.count" to "1", "children.disabled_count" to "1")
        val c = compute(employee("20000.00", "2000.00", answers, details))
        c.relief("children").claimed.toPlainString() shouldBe "3067.75"
        val d = c.relief("children_disabled")
        d.usedByOther!!.toPlainString() shouldBe "4932.25"
        d.claimed.toPlainString() shouldBe "1203.25"
        c.row("app10.children_disabled.used_by_other") shouldBe "4932.25"
        val missing = compute(employee("20000.00", "2000.00", SECOND + mapOf("L2" to "yes", "L1A" to "0"), details))
        missing.issues.single { it.code == "answer_missing" }.refs shouldBe listOf("answer:L1B")
    }

    @Test
    fun `the remainder warnings have texts in both languages with the amounts filled in`() {
        listOf("relief_remainder_children", "relief_remainder_children_disabled").forEach { code ->
            val t = Cases.messages.issue(code, mapOf("amount" to "1.00", "used" to "2.00", "currency" to "EUR"))
            t.bg shouldContain "1.00 EUR"
            t.en shouldContain "2.00 EUR"
            t.en.contains("{") shouldBe false
        }
    }
}
