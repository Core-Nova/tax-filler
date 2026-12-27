package bg.taxfiller.engine.payroll

import bg.taxfiller.engine.model.CivilContractInput
import bg.taxfiller.engine.model.Declaration6Column
import bg.taxfiller.engine.model.PayrollAbsence
import bg.taxfiller.engine.model.PayrollBirthGroup
import bg.taxfiller.engine.model.PayrollContract
import bg.taxfiller.engine.model.PayrollDeclarationsInput
import bg.taxfiller.engine.model.PayrollEntry
import bg.taxfiller.engine.model.PayrollInput
import bg.taxfiller.engine.model.PayrollTaxPaid
import bg.taxfiller.engine.payroll.PayrollFixtures.declarations
import bg.taxfiller.engine.payroll.PayrollFixtures.declare
import bg.taxfiller.engine.payroll.PayrollFixtures.entry
import bg.taxfiller.engine.payroll.PayrollFixtures.month
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.math.BigDecimal
import java.time.LocalDate

/** TX11: declarations 1 and 6 built from the month, the official example of the tax authority first. */
class DeclarationsTest {
    private fun sum(text: String) = BigDecimal(text)

    private fun column(
        input: PayrollDeclarationsInput,
        kind: String,
    ): Map<String, String> =
        declare(input)
            .declaration6
            .first { it.paymentKind == kind }
            .amounts
            .mapValues { "${it.value}" }

    /** Handbook of the NRA, fiche IV.I.5: two people in January 2026, with the fields it prints. */
    @Test
    fun `the official example gives the sums of the handbook`() {
        val contract = PayrollContract("02", PayrollBirthGroup.AFTER_1959, 1, 4, 1, "05")
        val x = entry("x", PayrollInput("2026-01", contract, sum("2073.47")))
        val y =
            entry(
                "y",
                PayrollInput(
                    "2026-01",
                    contract.copy(insuredKind = "01", birthGroup = PayrollBirthGroup.BEFORE_1960, category = 3),
                    sum("1647.28"),
                ),
            )
        val yRow = declare(declarations(y)).declaration1.single().fields + mapOf("17" to "424.10", "18" to "4.8")

        val one = column(declarations(x), "5")
        one shouldBe mapOf("10" to "485.20", "12" to "103.68", "13" to "248.82", "14" to "165.88")
        column(declarations(y.copy(row = yRow)), "5") shouldBe mapOf("10" to "418.41", "14" to "152.14")
        column(declarations(x, y.copy(row = yRow)), "5") shouldBe
            mapOf("10" to "903.61", "12" to "103.68", "13" to "248.82", "14" to "318.02")
    }

    @Test
    fun `an ordinary month fills declaration 1 and 6`() {
        val computed = declare(declarations(entry()))
        computed.declaration1.single().fields shouldBe
            mapOf(
                "2" to "11",
                "3" to "2026",
                "4" to PayrollFixtures.EMPLOYER,
                "5" to PayrollFixtures.PERSON,
                "5.1" to "0",
                "6" to "Примерова",
                "7" to "ПП",
                "12" to "01",
                "12.1" to "2",
                "12.2" to "6210",
                "12.3" to "70",
                "16-days" to "21",
                "16-statutory" to "8",
                "16-agreed" to "8",
                "16.1" to "21",
                "16.7" to "168",
                "21" to "1590.00",
                "22-insurer" to "10.92",
                "22-insured" to "8.38",
                "22.1-insurer" to "4.8",
                "22.1-insured" to "3.2",
                "22.2" to "0.4",
                "26-insurer" to "2.8",
                "26-insured" to "2.2",
                "31" to "1590.00",
                "31a" to "137.09",
                "34" to "1233.81",
            )
        computed.declaration6.map { "${it.paymentKind} ${it.period} ${it.date} ${it.amounts}" } shouldBe
            listOf(
                "5 2026-11 2026-11-30 {10=313.23, 12=79.50, 14=127.20}",
                "8 2026-11 2026-11-30 {16=137.09}",
            )
        computed.accounts.map { "${it.account} ${it.amount}" } shouldBe
            listOf("SOCIAL 313.23", "PENSION_FUNDS 79.50", "HEALTH 127.20", "TAX 137.09")
        computed.findings.map { it.code } shouldBe listOf("tax.assumed_paid_in_month")
        computed.blocked shouldBe false
    }

    @Test
    fun `absences go to their own fields`() {
        val sick = listOf(PayrollAbsence("EMPLOYER_SICK", 2), PayrollAbsence("SICK_BENEFIT", 3))
        val fields = declare(declarations(entry(payroll = month.copy(absences = sick)))).declaration1.single().fields
        fields.filterKeys { it.startsWith("16") || it in setOf("17", "18", "21") } shouldBe
            mapOf(
                "16-days" to "21",
                "16-statutory" to "8",
                "16-agreed" to "8",
                "16.1" to "16",
                "16.2" to "3",
                "16.A" to "2",
                "16.7" to "128",
                "17" to "88.60",
                "18" to "4.8",
                "21" to "1317.43",
            )
        val unpaid = month.copy(absences = listOf(PayrollAbsence("PARENTAL_UNPAID", 21)))
        val away = declare(declarations(entry(payroll = unpaid)))
        away.declaration1
            .single()
            .fields
            .filterKeys { it in setOf("16.1", "16.3", "21", "22-insurer", "27", "28") } shouldBe
            mapOf("16.3" to "21", "27" to "310.10", "28" to "8")
        away.blocked shouldBe false
    }

    @Test
    fun `a second contract over the cap still has a row, with its days as service only`() {
        val second = month.copy(contract = month.contract.copy(insuredKind = "04"), earlierInsurable = sum("2300.00"))
        val computed = declare(declarations(entry(payroll = second)))
        val fields = computed.declaration1.single().fields
        listOf(fields["16.4"], fields["16.1"], fields["21"], fields["22-insurer"]) shouldBe listOf("21", null, null, null)
        computed.blocked shouldBe false
        computed.declaration6.map { it.paymentKind } shouldBe listOf("8")
    }

    private val civil = CivilContractInput("2026-11", "307", sum("1000.00"), PayrollBirthGroup.AFTER_1959)

    private fun civilEntry(input: CivilContractInput): PayrollEntry =
        entry("c", null).copy(civil = input, civilDays = 5, personActivity = null)

    @Test
    fun `a civil contract has kind 14, payment kind 4 and no income tax in declaration 6`() {
        val computed = declare(declarations(civilEntry(civil)))
        val fields = computed.declaration1.single().fields
        listOf("12", "16-days", "16-agreed", "21", "22-insurer", "22.2", "31").map { fields[it] } shouldBe
            listOf("14", "5", "0", "750.00", "8.22", null, null)
        computed.declaration6.map { "${it.paymentKind} ${it.amounts}" } shouldBe listOf("4 {10=111.00, 12=37.50, 14=60.00}")
        computed.findings shouldBe emptyList()
        declare(declarations(civilEntry(civil.copy(amount = sum("500.00"))))).declaration1 shouldBe emptyList()
    }

    @Test
    fun `the tax follows the month it was withheld in, late pay its day, pay not accrued the 25th`() {
        val paid =
            declarations(entry(), entry("late").copy(latePaidOn = LocalDate.of(2027, 1, 8)))
                .copy(paidIn = "2026-12", taxPaid = listOf(PayrollTaxPaid("2026-12", sum("274.18"))))
        declare(paid).declaration6.map { "${it.paymentKind} ${it.period} ${it.date}" } shouldBe
            listOf("5 2026-11 2026-12-31", "8 2026-12 2026-12-31", "6 2026-11 2027-01-08")
        val waiting = declarations(entry()).copy(notAccrued = true, taxPaid = emptyList())
        declare(waiting).declaration6.map { "${it.paymentKind} ${it.date}" } shouldBe listOf("5 2026-12-25")
        declare(waiting).findings shouldBe emptyList<Any>()
    }

    @Test
    fun `columns of another program are kept as they are and checked`() {
        val theirs = Declaration6Column("5", "2026-11", mapOf("10" to sum("313.22")), LocalDate.of(2026, 11, 30))
        val computed = declare(declarations(entry()).copy(declaration6 = listOf(theirs), taxPaid = emptyList()))
        computed.declaration6 shouldBe listOf(theirs)
        computed.findings.map { "${it.code} ${it.field}" } shouldBe listOf("D6-01 10", "D6-03 12", "D6-04 14")
    }
}
