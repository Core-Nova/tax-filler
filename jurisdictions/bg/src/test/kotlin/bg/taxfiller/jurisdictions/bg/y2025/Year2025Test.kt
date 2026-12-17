package bg.taxfiller.jurisdictions.bg.y2025

import bg.taxfiller.jurisdiction.CalculationInput
import bg.taxfiller.jurisdiction.CountryCode
import bg.taxfiller.jurisdiction.JurisdictionKey
import bg.taxfiller.jurisdiction.JurisdictionRegistry
import bg.taxfiller.jurisdictions.bg.ParameterSet
import bg.taxfiller.jurisdictions.bg.TestPacks
import bg.taxfiller.jurisdictions.bg.model.Computation
import bg.taxfiller.jurisdictions.bg.y2026.Cases
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import io.kotest.matchers.types.shouldBeInstanceOf
import org.junit.jupiter.api.Test
import java.time.LocalDate

/**
 * CY20: tax year 2025 runs the 2026 steps on its own pack (BGN, the 2025 amounts). Synthetic cases only; the hand-worked
 * golden cases are tax-engine's `golden/BG/2025`.
 */
class Year2025Test {
    private val registry = JurisdictionRegistry.load(countries = setOf(CountryCode.of("BG")))
    private val key = JurisdictionKey.of("BG", 2025)
    private val pack = TestPacks.bg2025
    private val parameters = ParameterSet.parse(requireNotNull(pack.read(ParameterSet.FILE)))

    private fun compute(input: CalculationInput): Computation =
        registry
            .calculator(key)
            .calculate(pack, input)
            .computation.document as Computation

    @Test
    fun `the 2025 pack is a BGN pack served by the 2025 calculator`() {
        registry.calculator(key).shouldBeInstanceOf<Bg2025Calculator>()
        pack.header.currency.currencyCode shouldBe "BGN"
        pack.header.filingDeadline shouldBe LocalDate.of(2026, 4, 30)
        parameters.taxYear shouldBe 2025
        parameters.currency shouldBe "BGN"
        val c = compute(Cases.employee("18000.00", "1800.00"))
        c.taxYear shouldBe 2025
        c.currency shouldBe "BGN"
    }

    @Test
    fun `every amount of 2025 is confirmed, so a case with a child and donations needs no verify of an amount`() {
        val amounts = parameters.parameters.filter { it.unit == "BGN" }
        amounts.filter { it.provisional }.map { it.key }.shouldBeEmpty()
        val c =
            compute(
                Cases.employee(
                    "18000.00",
                    "1800.00",
                    mapOf("S3" to "yes", "L1" to "no", "L2" to "no"),
                    mapOf("children.count" to "1"),
                ),
            )
        c.reliefs
            .single()
            .allowed
            .toPlainString() shouldBe "6000.00"
        c.verify.filter { it.startsWith("relief.children") }.shouldBeEmpty()
    }

    @Test
    fun `no discount is offered on a 2025 return, while the same case of 2026 gets one`() {
        val input = Cases.employee("18000.00", "1700.00")
        val late = compute(input)
        late.tax.result.toPlainString() shouldBe "100.00"
        late.tax.discount.eligible shouldBe false
        late.tax.discount.toPayAfter
            .toPlainString() shouldBe "100.00"
        Cases
            .compute(input)
            .tax.discount.eligible shouldBe true
    }

    @Test
    fun `the self-insured thresholds change on 1 April 2025`() {
        val answers =
            Cases.answers(
                listOf("freelance"),
                "F1" to "civil",
                "F2" to listOf("individuals"),
                "F3" to "yes",
                "F4" to "none",
                "F5" to "20000.00",
                "F6" to "1000.00",
                "F7" to 12,
            )
        val e = requireNotNull(compute(CalculationInput(answers = answers)).equalisation)
        e.months.map { it.minimum.toPlainString() }.distinct() shouldContainExactly listOf("933", "1077")
        e.months
            .filter { it.month <= 3 }
            .map { it.maximum.toPlainString() }
            .distinct() shouldContainExactly listOf("3750")
        e.months
            .filter { it.month >= 4 }
            .map { it.maximum.toPlainString() }
            .distinct() shouldContainExactly listOf("4130")
        e.minimumTotal.toPlainString() shouldBe "12492.00"
        e.maximumTotal.toPlainString() shouldBe "48420.00"
        e.balance.toPlainString() shouldBe "834.00"
    }
}
