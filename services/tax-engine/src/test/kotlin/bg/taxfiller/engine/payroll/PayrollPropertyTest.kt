package bg.taxfiller.engine.payroll

import bg.taxfiller.engine.model.PayrollAbsence
import bg.taxfiller.engine.model.PayrollInput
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

/** TX11: what holds for any pay, month and absences. Fixed seed. */
@OptIn(ExperimentalKotest::class)
class PayrollPropertyTest {
    private val config = PropTestConfig(seed = 20261227L, iterations = 300)

    private val inputs =
        arbitrary {
            val sick = Arb.int(0..2).bind()
            val benefit = Arb.int(0..5).bind()
            val unpaid = Arb.int(0..5).bind()
            PayrollInput(
                period = "2026-%02d".format(Arb.int(1..12).bind()),
                contract =
                    PayrollFixtures.contract.copy(
                        floorRow = Arb.element(1, 13, 58, 70, 99).bind(),
                        professionGroup = Arb.int(1..9).bind(),
                    ),
                basicPay = BigDecimal(Arb.int(62_020..500_000).bind()).movePointLeft(2),
                absences =
                    listOf(
                        PayrollAbsence("EMPLOYER_SICK", sick),
                        PayrollAbsence("SICK_BENEFIT", benefit),
                        PayrollAbsence("UNPAID_REQUESTED", unpaid),
                    ),
            )
        }

    @Test
    fun `P07 the net is what the parts leave, and the insurable income is inside its limits`() {
        runBlocking {
            checkAll(config, inputs) { input ->
                val computed = PayrollFixtures.compute(input)
                val t = computed.totals
                t.net shouldBe t.gross + t.nonTaxable - t.employeeContributions - t.tax - t.deductions
                t.employerCost shouldBe t.gross + t.nonTaxable + t.employerContributions
                (computed.insurable.amount <= computed.insurable.cap) shouldBe true
                computed.findings.map { it.code } shouldBe emptyList()
            }
        }
    }

    @Test
    fun `the declarations built from any month pass their own checks`() {
        runBlocking {
            checkAll(config, inputs) { input ->
                val computed = PayrollFixtures.declare(PayrollFixtures.declarations(PayrollFixtures.entry(payroll = input)))
                computed.findings.map { it.code } shouldBe listOf("tax.assumed_paid_in_month").take(computed.findings.size)
            }
        }
    }
}
