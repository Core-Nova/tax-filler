package bg.taxfiller.engine.corporate

import bg.taxfiller.engine.corporate.CorporateFixtures.compute
import bg.taxfiller.engine.model.CorporateAdjustment
import bg.taxfiller.engine.model.CorporateAsset
import bg.taxfiller.engine.model.CorporateDepreciation
import bg.taxfiller.engine.model.CorporateDirection
import bg.taxfiller.engine.model.CorporateDonation
import bg.taxfiller.engine.model.CorporateLossInput
import bg.taxfiller.engine.model.CorporateReturnInput
import bg.taxfiller.engine.model.CorporateSection
import bg.taxfiller.engine.model.CorporateStatements
import io.kotest.common.ExperimentalKotest
import io.kotest.matchers.shouldBe
import io.kotest.property.Arb
import io.kotest.property.PropTestConfig
import io.kotest.property.arbitrary.arbitrary
import io.kotest.property.arbitrary.element
import io.kotest.property.arbitrary.int
import io.kotest.property.checkAll
import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.Test
import java.math.BigDecimal

/** TX13: what holds for any statements, assets, donations and losses. Fixed seed. */
@OptIn(ExperimentalKotest::class)
class CorporatePropertyTest {
    private fun cents(amount: Int) = BigDecimal(amount).movePointLeft(2)

    private val inputs =
        arbitrary {
            val sums = Arb.int(0..50_000_000)
            CorporateReturnInput(
                entityKind = Arb.element("company", "sole_trader", "association", "civil_partnership").bind(),
                statements = CorporateStatements(cents(sums.bind()), cents(sums.bind())),
                adjustments =
                    List(Arb.int(0..3).bind()) {
                        CorporateAdjustment("PROVISIONS", Arb.element(CorporateDirection.entries).bind(), cents(Arb.int(0..900_000).bind()))
                    },
                depreciation =
                    CorporateDepreciation(
                        accounting = cents(Arb.int(0..2_000_000).bind()),
                        assets =
                            List(Arb.int(0..3).bind()) { i ->
                                CorporateAsset(
                                    ref = "$i",
                                    category = Arb.element("I", "II", "III", "IV", "V", "VII").bind(),
                                    taxValue = cents(Arb.int(0..9_000_000).bind()),
                                    accumulated = cents(Arb.int(0..5_000_000).bind()),
                                    months = Arb.int(0..12).bind(),
                                    percent = BigDecimal(Arb.int(0..100).bind()),
                                )
                            },
                    ),
                donations =
                    listOf(
                        CorporateDonation(Arb.element("listed", "culture", "other").bind(), cents(Arb.int(0..5_000_000).bind())),
                    ),
                losses = (2019..2025).map { CorporateLossInput(it, cents(Arb.int(0..3_000_000).bind())) },
            )
        }

    @Test
    fun `the working paper adds up to the result`(): Unit =
        runBlocking {
            checkAll(PropTestConfig(seed = 20261227L, iterations = 300), inputs) { input ->
                val computed = compute(input)
                val s = computed.summary
                val changes = computed.workingPaper.filter { it.section == CorporateSection.INCREASES }.sumOf { it.amount }
                changes.compareTo(s.increases) shouldBe 0
                (s.accountingResult + s.increases - s.decreases).compareTo(s.taxResult) shouldBe 0
                (s.taxProfit - s.taxLoss).compareTo(s.taxResult) shouldBe 0
                (s.taxProfit.signum() == 0 || s.taxLoss.signum() == 0) shouldBe true
                (s.lossUsed.signum() == 0 || s.taxResult.signum() >= 0) shouldBe true
                computed.losses.sumOf { it.used }.compareTo(s.lossUsed) shouldBe 0
                (s.annualTax - s.advancesPaid).compareTo(s.toPay - s.overpaid) shouldBe 0
                computed.workingPaper.all { it.amount.signum() >= 0 && it.amount.scale() == 2 } shouldBe true
                computed.assets.zip(input.depreciation!!.assets).all { (after, before) ->
                    after.left.signum() >= 0 && after.depreciation <= before.taxValue
                } shouldBe true
            }
        }
}
