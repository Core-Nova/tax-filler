package bg.taxfiller.engine.payroll

import bg.taxfiller.engine.model.CivilContractInput
import bg.taxfiller.engine.model.CivilInsurance
import bg.taxfiller.engine.model.PayrollBirthGroup
import bg.taxfiller.engine.model.PayrollInput
import bg.taxfiller.engine.model.PayrollTotals
import bg.taxfiller.engine.rules.payroll.CivilContractCalculator
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.dataformat.yaml.YAMLFactory
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.DynamicTest
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestFactory
import java.math.BigDecimal

/** TX11: months computed by hand (`src/test/resources/golden-payroll`), the worked examples of the tax-law skill among them. */
class PayrollGoldenTest {
    private val yaml = ObjectMapper(YAMLFactory()).findAndRegisterModules()

    @TestFactory
    fun `a golden month gives its lines, contributions and totals`(): List<DynamicTest> =
        requireNotNull(javaClass.getResourceAsStream("/golden-payroll/BG/2026/month.yaml"))
            .use { yaml.readTree(it) }
            .map { case -> DynamicTest.dynamicTest(case.path("name").textValue()) { check(case) } }

    private fun check(case: JsonNode) {
        val computed = PayrollFixtures.compute(yaml.treeToValue(case.path("input"), PayrollInput::class.java))
        computed.lines.associate { it.kind to "${it.amount}" } shouldBe texts(case.path("lines"))
        listOf("${computed.insurable.amount}", computed.insurable.reason.name) shouldBe case.path("insurable").map { it.textValue() }
        computed.contributions.associate { it.kind to listOf("${it.base}", "${it.employer}", "${it.employee}") } shouldBe
            case
                .path("contributions")
                .properties()
                .asSequence()
                .associate { (kind, row) -> kind to row.map { it.textValue() } }
        totals(computed.totals) shouldBe texts(case.path("totals"))
        computed.findings.map { it.code } shouldBe case.path("findings").map { it.textValue() }
    }

    private fun texts(node: JsonNode): Map<String, String> = node.properties().asSequence().associate { it.key to it.value.textValue() }

    private fun totals(t: PayrollTotals): Map<String, String> =
        mapOf(
            "gross" to t.gross,
            "nonTaxable" to t.nonTaxable,
            "employeeContributions" to t.employeeContributions,
            "tax" to t.tax,
            "deductions" to t.deductions,
            "net" to t.net,
            "employerContributions" to t.employerContributions,
            "employerCost" to t.employerCost,
        ).mapValues { it.value.setScale(2).toPlainString() }

    private val civil =
        CivilContractInput("2026-11", "307", BigDecimal("1000.00"), PayrollBirthGroup.AFTER_1959, withholdInFourthQuarter = true)

    private fun civil(input: CivilContractInput) = CivilContractCalculator(PayrollFixtures.pack).compute(input)

    @Test
    fun `example F, a civil contract of a person not insured elsewhere`() {
        val computed = civil(civil)
        computed.insurance shouldBe CivilInsurance.INSURED
        computed.contributions.map { "${it.kind} ${it.employer} ${it.employee}" } shouldBe
            listOf("SOCIAL 61.65 49.35", "UNIVERSAL 21.00 16.50", "HEALTH 36.00 24.00")
        listOf(computed.base, computed.employeeContributions, computed.payerContributions, computed.tax.withheld, computed.paidOut)
            .map { "$it" } shouldBe listOf("750.00", "89.85", "118.65", "66.02", "844.13")
    }

    @Test
    fun `no advance tax is withheld in the fourth quarter unless the person asks`() {
        val computed = civil(civil.copy(withholdInFourthQuarter = false))
        "${computed.tax.amount} ${computed.tax.withheld} ${computed.paidOut}" shouldBe "66.02 0.00 910.15"
        "${civil(civil.copy(period = "2026-09", withholdInFourthQuarter = false)).tax.withheld}" shouldBe "66.02"
    }

    @Test
    fun `tax withheld from a person with reduced working capacity is questioned, not computed otherwise`() {
        // ЗДДФЛ чл. 43, ал. 2: due only above a yearly income the payment does not show
        val september = civil(civil.copy(period = "2026-09", reducedCapacity = true))
        "${september.tax.withheld} ${september.paidOut}" shouldBe "66.02 844.13"
        september.findings.map { "${it.code} ${it.severity}" } shouldBe listOf("civil.reduced_capacity WARNING")
        civil(civil.copy(period = "2026-09")).findings shouldBe emptyList()
        civil(civil.copy(withholdInFourthQuarter = false, reducedCapacity = true)).findings shouldBe emptyList()
    }

    @Test
    fun `a civil contract below the minimum wage is insured only when the person is insured elsewhere`() {
        val small = civil.copy(amount = BigDecimal("800.00"))
        civil(small).insurance shouldBe CivilInsurance.BELOW_MINIMUM_WAGE
        "${civil(small).paidOut}" shouldBe "740.00"
        civil(small.copy(insuredElsewhere = true)).insurance shouldBe CivilInsurance.INSURED
    }

    @Test
    fun `a pensioner owes health insurance only, a self-insured person and one at the cap nothing`() {
        civil(civil.copy(pensioner = true)).contributions.map { it.kind } shouldBe listOf("HEALTH")
        civil(civil.copy(pensioner = true, pensionByChoice = true)).contributions.size shouldBe 3
        val own = civil(civil.copy(selfInsured = true))
        own.insurance shouldBe CivilInsurance.SELF_INSURED
        "${own.paidOut}" shouldBe "1000.00"
        val capped = civil(civil.copy(insuredElsewhere = true, earlierInsurable = BigDecimal("2300.00")))
        capped.insurance shouldBe CivilInsurance.CAP_REACHED
        capped.contributions shouldBe emptyList()
        "${civil(civil.copy(insuredElsewhere = true, earlierInsurable = BigDecimal("2000.00"))).insurable}" shouldBe "300.00"
    }
}
