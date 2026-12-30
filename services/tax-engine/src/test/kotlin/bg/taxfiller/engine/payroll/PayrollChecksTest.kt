package bg.taxfiller.engine.payroll

import bg.taxfiller.engine.model.PayrollAbsence
import bg.taxfiller.engine.model.PayrollComparison
import bg.taxfiller.engine.model.PayrollDeduction
import bg.taxfiller.engine.model.PayrollInput
import bg.taxfiller.engine.model.PayrollItem
import bg.taxfiller.engine.model.PayrollSeniority
import bg.taxfiller.engine.payroll.PayrollFixtures.contract
import bg.taxfiller.engine.payroll.PayrollFixtures.month
import io.kotest.matchers.collections.shouldContain
import io.kotest.matchers.collections.shouldNotContain
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.math.BigDecimal
import java.time.LocalDate

/** TX11: each check P01 to P12 with a month that breaks it and one at its limit, and what the pack does not hold. */
class PayrollChecksTest {
    private fun codes(input: PayrollInput) = PayrollFixtures.codes(input)

    private fun compared(comparison: PayrollComparison) = codes(month.copy(comparison = comparison))

    private fun sum(text: String) = BigDecimal(text)

    private fun absent(
        kind: String,
        days: Int,
        dailyPay: String? = null,
        continuation: Boolean = false,
    ) = PayrollAbsence(kind, days, continuation, dailyPay = dailyPay?.let(::sum))

    @Test
    fun `P01 basic pay below the minimum wage for the hours`() {
        codes(month.copy(basicPay = sum("620.19"))) shouldBe listOf("P01")
        codes(month.copy(basicPay = sum("620.20"))) shouldBe emptyList()
        codes(month.copy(basicPay = sum("310.10"), contract = contract.copy(agreedDailyHours = sum("4.00")))) shouldBe emptyList()
    }

    @Test
    fun `P02 days that do not add up to the contract`() {
        codes(month.copy(daysWorked = 20)) shouldBe listOf("P02")
        codes(month.copy(daysWorked = 21)) shouldBe emptyList()
        val joined = month.copy(contract = contract.copy(startedOn = LocalDate.of(2026, 11, 16)))
        codes(joined) shouldBe emptyList()
        PayrollFixtures.compute(joined).days.worked shouldBe 11
    }

    @Test
    fun `P03 seniority below the minimum percent`() {
        codes(month.copy(seniority = PayrollSeniority(10, sum("0.50")))) shouldBe listOf("P03")
        codes(month.copy(seniority = PayrollSeniority(10, sum("1.00")))) shouldBe emptyList()
        codes(month.copy(seniority = PayrollSeniority(10, sum("0.50")), contract = contract.copy(main = false))) shouldBe emptyList()
    }

    @Test
    fun `P04 the insurable income stays inside its limits, and the cap wins over the floor`() {
        val second = PayrollFixtures.compute(month.copy(earlierInsurable = sum("2200.00")))
        "${second.insurable.amount} ${second.insurable.reason}" shouldBe "100.00 CAP"
        second.findings shouldBe emptyList()
        PayrollFixtures.compute(month.copy(earlierInsurable = sum("2300.00"))).contributions shouldBe emptyList()
    }

    @Test
    fun `P05 and P06 sick days of the employer`() {
        codes(month.copy(absences = listOf(absent("EMPLOYER_SICK", 3)))) shouldBe listOf("P05")
        codes(month.copy(absences = listOf(absent("EMPLOYER_SICK", 1, continuation = true)))) shouldBe listOf("P05")
        codes(month.copy(absences = List(2) { absent("EMPLOYER_SICK", 2) })) shouldBe emptyList()
        codes(month.copy(absences = listOf(absent("EMPLOYER_SICK", 2, "52.99")))) shouldBe listOf("P06")
        codes(month.copy(absences = listOf(absent("EMPLOYER_SICK", 2, "53.00")))) shouldBe emptyList()
    }

    @Test
    fun `P07 the net of the payroll sheet`() {
        compared(PayrollComparison(sheetNet = sum("1233.80"))) shouldBe listOf("P07")
        compared(PayrollComparison(sheetNet = sum("1233.81"))) shouldBe emptyList()
    }

    @Test
    fun `P08 deductions need consent and leave something`() {
        codes(month.copy(deductions = listOf(PayrollDeduction("OTHER_AGREED", sum("10.00"))))) shouldBe listOf("P08")
        codes(month.copy(deductions = listOf(PayrollDeduction("OTHER_AGREED", sum("10.00"), consent = true)))) shouldBe emptyList()
        codes(month.copy(deductions = listOf(PayrollDeduction("ADVANCE", sum("1233.82"))))) shouldBe listOf("P08")
    }

    @Test
    fun `P09 a garnishment needs a limit`() {
        val garnished = month.copy(deductions = listOf(PayrollDeduction("GARNISHMENT", sum("100.00"))))
        codes(garnished) shouldBe listOf("P09")
        codes(garnished.copy(comparison = PayrollComparison(garnishmentLimit = sum("99.99")))) shouldBe listOf("P09")
        codes(garnished.copy(comparison = PayrollComparison(garnishmentLimit = sum("100.00")))) shouldBe emptyList()
    }

    @Test
    fun `P10 to P12 compare with the year and the previous month`() {
        val unpaid = month.copy(absences = listOf(absent("UNPAID_REQUESTED", 5)))
        codes(unpaid.copy(comparison = PayrollComparison(unpaidDaysBefore = 26))) shouldBe listOf("P10")
        codes(unpaid.copy(comparison = PayrollComparison(unpaidDaysBefore = 25))) shouldBe emptyList()
        compared(PayrollComparison(previousGross = sum("1300.00"))) shouldBe listOf("P11")
        compared(PayrollComparison(previousGross = sum("1300.00"), changeExplained = true)) shouldBe emptyList()
        compared(PayrollComparison(previousGross = sum("1325.00"))) shouldBe emptyList()
        val leave = month.copy(absences = listOf(absent("PAID_LEAVE", 5, "75.00")))
        codes(leave.copy(comparison = PayrollComparison(leaveBalance = 4))) shouldBe listOf("P12")
        codes(leave.copy(comparison = PayrollComparison(leaveBalance = 5))) shouldBe emptyList()
    }

    @Test
    fun `leave without an average uses the agreed pay and says so`() {
        val computed = PayrollFixtures.compute(month.copy(absences = listOf(absent("PAID_LEAVE", 5))))
        computed.findings.map { it.code } shouldBe listOf("payroll.leave_base")
        "${computed.lines.last().amount}" shouldBe "378.57"
        computed.days.insured shouldBe 21
    }

    @Test
    fun `what the pack does not hold is reported, never guessed`() {
        codes(month.copy(contract = contract.copy(floorRow = 87))) shouldBe listOf("payroll.floor_missing")
        codes(month.copy(contract = contract.copy(floorRow = 85, professionGroup = 4))) shouldBe listOf("payroll.floor_missing")
        codes(month.copy(contract = contract.copy(accidentActivity = "45"))) shouldBe listOf("payroll.accident_missing")
        val farmer = PayrollFixtures.compute(month.copy(contract = contract.copy(insuredKind = "13")))
        farmer.findings.map { it.code } shouldBe listOf("payroll.kind_not_supported")
        farmer.contributions shouldBe emptyList()
        codes(month.copy(contract = contract.copy(insuredKind = "02"))) shouldBe listOf("payroll.category")
        codes(month.copy(reducedCapacity = true)) shouldBe listOf("payroll.reduced_capacity")
    }

    @Test
    fun `items follow their own flags, and voluntary contributions free a part of the tax base`() {
        val computed =
            PayrollFixtures.compute(
                month.copy(
                    items = listOf(PayrollItem("TRAVEL_ALLOWANCE", sum("40.00")), PayrollItem("SOCIAL_EXPENSE_IN_KIND", sum("30.00"))),
                    deductions = listOf(PayrollDeduction("VOLUNTARY_PENSION", sum("200.00"), consent = true)),
                ),
            )
        "${computed.insurable.pay} ${computed.totals.gross} ${computed.totals.nonTaxable}" shouldBe "1620.00 1590.00 40.00"
        // the tax base is 1590.00 - (135.76 + 35.64 + 51.84); a tenth of it is free
        "${computed.tax.relief} ${computed.tax.base} ${computed.tax.amount}" shouldBe "136.68 1230.08 123.01"
    }

    @Test
    fun `social expenses are insurable on top of the minimum income, not towards it`() {
        // a manager at the common minimum of 936.00: НЕВДПОВ чл. 2, ал. 5
        val manager = month.copy(contract = contract.copy(professionGroup = 1), basicPay = sum("800.00"), seniority = null)
        val social = manager.copy(items = listOf(PayrollItem("SOCIAL_EXPENSE_CASH", sum("150.00"))))
        val computed = PayrollFixtures.compute(social)
        computed.insurable.run { "$pay $outsideFloor $floor $amount $reason" } shouldBe "950.00 150.00 936.00 1086.00 FLOOR"
        computed.contributions.run { "${sumOf { it.employer } + sumOf { it.employee }}" } shouldBe "355.12"
        computed.findings shouldBe emptyList()
        // above the minimum nothing changes, and the cap still wins
        PayrollFixtures
            .compute(social.copy(basicPay = sum("936.00")))
            .insurable
            .run { "$amount $reason" } shouldBe "1086.00 PAY"
        PayrollFixtures
            .compute(social.copy(earlierInsurable = sum("1300.00")))
            .insurable
            .run { "$amount $reason" } shouldBe "1000.00 CAP"
    }

    private fun servant(
        period: String,
        days: Int = 0,
        category: Int = 3,
    ) = month.copy(
        period = period,
        contract = contract.copy(insuredKind = "05", category = category, floorRow = null, professionGroup = null),
        basicPay = sum("2000.00"),
        seniority = null,
        absences = if (days == 0) emptyList() else listOf(absent("SICK_BENEFIT", days)),
    )

    @Test
    fun `benefit days cost what the employer owes of the health contribution, by group and month`() {
        val health = { input: PayrollInput -> PayrollFixtures.compute(input).contributions.single { it.kind == "HEALTH_BENEFIT" } }
        // ЗЗО чл. 40, ал. 1, т. 5: all 8 percent from the institution until July 2026, then 80:20
        health(servant("2026-07", days = 10)).run { "$base $employerPercent $employer $employee" } shouldBe "239.42 8 19.15 0.00"
        health(servant("2026-11", days = 10)).run { "$base $employerPercent $employer $employee" } shouldBe "295.33 6.4 18.90 0.00"
        health(month.copy(absences = listOf(absent("SICK_BENEFIT", 10)))).run { "$base $employerPercent $employer" } shouldBe
            "295.33 4.8 14.18"
    }

    @Test
    fun `a civil servant in labour category two has the occupational fund, and the open question of 2026 is said`() {
        val computed = PayrollFixtures.compute(servant("2026-11", category = 2))
        computed.contributions.single { it.kind == "PROFESSIONAL" }.run { "$employerPercent $employer $employee" } shouldBe "7 140.00 0.00"
        computed.findings shouldBe emptyList()
        PayrollFixtures.pack.verify(computed.topics).map { it.key } shouldContain "state_category_points"
        val third = PayrollFixtures.compute(servant("2026-11"))
        third.contributions.none { it.kind == "PROFESSIONAL" } shouldBe true
        PayrollFixtures.pack.verify(third.topics).map { it.key } shouldNotContain "state_category_points"
    }

    @Test
    fun `the calendar of the year`() {
        (1..12).map {
            PayrollFixtures.pack.workingDays(
                java.time.YearMonth.of(2026, it),
            )
        } shouldBe listOf(20, 20, 21, 20, 18, 22, 23, 21, 20, 22, 21, 20)
        PayrollFixtures.compute(month.copy(period = "2026-01")).topics shouldBe setOf("DECLARED_DAY_OFF")
    }
}
