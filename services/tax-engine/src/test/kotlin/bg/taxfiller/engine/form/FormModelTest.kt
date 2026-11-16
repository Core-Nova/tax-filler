package bg.taxfiller.engine.form

import bg.taxfiller.engine.rules.y2026.ReliefRules2026
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.collections.shouldContain
import io.kotest.matchers.collections.shouldContainAll
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import org.junit.jupiter.api.Test

class FormModelTest {
    private fun model(rows: String): String =
        listOf(
            "formVersion: t",
            "taxYear: 2026",
            "parts:",
            "  - id: IV",
            "    title: { bg: 'б', en: 'e' }",
            "    rows:",
            rows,
            "appendices: []",
        ).joinToString("\n")

    private fun row(
        code: String,
        from: String,
        extra: String = "",
    ) = "      - { code: '$code', label: { bg: 'б', en: 'e' }, from: '$from'$extra }"

    private fun load(rows: String) = FormModel.parse(model(rows))

    @Test
    fun `the 2026 form model loads and every path reads on the prototype`() {
        val model = FormModel.load(2026)
        model.taxYear shouldBe 2026
        model.parts.map { it.id } shouldBe listOf("I", "II", "III", "IV", "V", "VI")
        model.appendices.map { it.id } shouldBe listOf("1", "3", "4", "5", "6", "10")
        model.parts.single { it.id == "III" }.derived shouldBe "appendices"
    }

    @Test
    fun `an unknown path fails the load with the row and the path`() {
        val e = shouldThrow<IllegalArgumentException> { load(row("main.IV.x", "tax.nothing")) }
        e.message shouldContain "tax.nothing"
    }

    @Test
    fun `an unknown filter field fails the load`() {
        shouldThrow<IllegalArgumentException> { load(row("main.IV.x", "reliefs[colour=a].allowed")) }
    }

    @Test
    fun `a category outside the closed set fails the load`() {
        val e = shouldThrow<IllegalArgumentException> { load(row("main.IV.x", "incomes[category=SALES].taxable", ", total: true")) }
        e.message shouldContain "SALES"
    }

    @Test
    fun `a path that does not reach an amount fails the load`() {
        shouldThrow<IllegalArgumentException> { load(row("main.IV.x", "tax.rate")) }
        shouldThrow<IllegalArgumentException> { load(row("main.IV.x", "tax")) }
    }

    @Test
    fun `a path through the whole list needs total`() {
        shouldThrow<IllegalArgumentException> { load(row("main.IV.x", "incomes[].taxable")) }
        shouldThrow<IllegalArgumentException> { load(row("main.IV.x", "taxableBase", ", total: true")) }
        load(row("main.IV.x", "incomes[].taxable", ", total: true")).allRows().size shouldBe 1
    }

    @Test
    fun `repeat rows and their codes must agree`() {
        val repeat = ", repeat: 'incomes[category=RENT]'"
        shouldThrow<IllegalArgumentException> { load(row("main.IV.x", "taxable", repeat)) }
        shouldThrow<IllegalArgumentException> { load(row("main.IV.x[]", "taxableBase")) }
        shouldThrow<IllegalArgumentException> { load(row("main.IV.x[]", "taxable", ", repeat: 'tax.due'")) }
        load(row("main.IV.x[]", "taxable", repeat)).allRows().size shouldBe 1
    }

    @Test
    fun `duplicate codes, unknown properties and unknown signs are refused`() {
        shouldThrow<IllegalArgumentException> { load(row("main.IV.x", "taxableBase") + "\n" + row("main.IV.x", "totalBase")) }
        shouldThrow<IllegalArgumentException> { load(row("main.IV.x", "taxableBase", ", frm: 1")) }
        shouldThrow<IllegalArgumentException> { load(row("main.IV.x", "tax.result", ", sign: both")) }
    }

    @Test
    fun `the relief keys the 2026 form reads are real relief keys`() {
        val known = ReliefRules2026.all().map { it.key } + "employer_applied"
        val paths =
            FormModel
                .load(2026)
                .allRows()
                .flatMap { listOfNotNull(it.from, it.repeat) }
                .map { FormPath.parse(it) }
        val used =
            paths
                .flatMap { it.filters }
                .filter { it.field == "key" }
                .map { it.value }
                .toSet()
        used.forEach { known shouldContain it }
        used shouldContainAll listOf("children", "working_capacity", "donations")
    }

    @Test
    fun `no row of the 2026 form claims a number of the official form`() {
        FormModel.load(2026).allRows().all { it.formRow == null } shouldBe true
    }
}
