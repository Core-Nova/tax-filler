package bg.taxfiller.engine.corporate

import bg.taxfiller.engine.model.CorporateInstalments
import bg.taxfiller.engine.rules.PackPaths
import bg.taxfiller.engine.rules.corporate.CorporateMain
import bg.taxfiller.engine.rules.corporate.CorporatePack
import bg.taxfiller.engine.rules.corporate.CorporatePackCheck
import bg.taxfiller.engine.rules.corporate.CorporateParts
import bg.taxfiller.engine.rules.corporate.CorporateRulesDef
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import org.junit.jupiter.api.DynamicTest
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestFactory
import java.math.BigDecimal

/** TX13: a mistake in the company tax files of a pack stops the service at start and says where it is. */
class CorporatePackCheckTest {
    private val good = CorporateFixtures.pack
    private val files = Files(good.main, good.parts, CorporateRulesDef(1, good.book.rules))

    private data class Files(
        val main: CorporateMain,
        val parts: CorporateParts,
        val rules: CorporateRulesDef,
    ) {
        fun problems(year: Int = 2026) = CorporatePackCheck.problems(CorporatePack(main, parts, rules), year)
    }

    @TestFactory
    fun `a pack file that does not agree with the others is refused`(): List<DynamicTest> {
        val parts = good.parts
        val percent = BigDecimal(101)
        val categories = parts.assets.categories
        val sizes = parts.sizes
        val instalments = parts.advances.instalments
        return listOf(
            "no text for line INCOME" to files.copy(main = good.main.copy(lines = good.main.lines.drop(1))),
            "no text for rule corporate.statements_inconsistent" to files.copy(rules = CorporateRulesDef(1, good.book.rules.drop(1))),
            "company has a wrong percentage" to
                files.copy(main = good.main.copy(entityKinds = good.main.entityKinds.map { it.copy(taxPercent = percent) })),
            "adjustment DEPRECIATION is missing" to
                files.copy(parts = parts.copy(adjustments = parts.adjustments.copy(adjustments = parts.adjustments.adjustments.drop(1)))),
            "asset category VI needs either a percentage or years" to
                files.copy(parts = parts.copy(assets = parts.assets.copy(categories = categories.map { it.copy(minYears = null) }))),
            "instalments QUARTERLY are not there once" to
                files.copy(
                    parts =
                        parts.copy(
                            advances = parts.advances.copy(instalments = instalments.filter { it.kind != CorporateInstalments.QUARTERLY }),
                        ),
                ),
            "only the last size has no limits" to
                files.copy(parts = parts.copy(sizes = sizes.copy(sizes = sizes.sizes.map { it.copy(limits = null) }))),
            "has unknown topic x" to
                files.copy(main = good.main.copy(verify = good.main.verify.map { it.copy(topic = "x") })),
        ).map { (message, broken) ->
            DynamicTest.dynamicTest(message) { broken.problems().joinToString("; ") shouldContain message }
        }
    }

    @Test
    fun `the files agree and are for their own year only`() {
        files.problems().shouldBeEmpty()
        files.problems(2027) shouldBe listOf("the files are for 2026, the pack for 2027")
    }

    @Test
    fun `the limits of the instalments are those of the deadline rules`() {
        val deadlines =
            CorporateFixtures.packs
                .jurisdictionPack(PackPaths.of(2026))
                .read("deadlines.yaml")!!
                .decodeToString()
        good.parts.advances.instalments
            .drop(1)
            .forEach { deadlines shouldContain it.netSalesAbove.toPlainString() }
    }
}
