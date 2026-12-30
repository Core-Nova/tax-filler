package bg.taxfiller.engine

import bg.taxfiller.engine.model.PayrollBirthGroup
import bg.taxfiller.engine.model.PayrollContract
import bg.taxfiller.engine.model.PayrollInput
import bg.taxfiller.engine.rules.DeadlineCalendar
import bg.taxfiller.engine.rules.PackPaths
import bg.taxfiller.engine.rules.RulePacks
import bg.taxfiller.engine.rules.payroll.PayrollCalculator
import bg.taxfiller.jurisdiction.PackScope
import bg.taxfiller.web.NotFoundException
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.collections.shouldContain
import io.kotest.matchers.collections.shouldNotContain
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import org.junit.jupiter.api.Test
import java.math.BigDecimal
import java.time.DayOfWeek
import java.time.LocalDate
import java.time.YearMonth

/** TX26: BG/2027 has only the rules of the months: they load and give the figures of 2027, and there is no return. */
class MonthlyPackTest {
    private val packs = RulePacks()
    private val key = PackPaths.of(2027)
    private val payroll = packs.payroll(key)

    @Test
    fun `the pack passes the start-up check and is found without a questions file`() {
        packs.validateAtStart()
        packs.keys() shouldContain key
        packs.header(key).scope shouldBe PackScope.MONTHLY
        packs.header(key).version.startsWith("2027.") shouldBe true
        packs.header(PackPaths.of(2026)).scope shouldBe PackScope.FULL
    }

    @Test
    fun `there is no annual return of 2027`() {
        listOf<() -> Any>({ packs.pack(key) }, { packs.interview(key) }, { packs.documents(key) }).forEach { read ->
            shouldThrow<NotFoundException> { read() }.code shouldBe "tax_year_not_supported"
        }
        shouldThrow<NotFoundException> { packs.payment(key) }.code shouldBe "payment_not_defined"
    }

    /** Worked example of the skill: above the cap, activity 62, born after 1959. */
    private val january =
        PayrollInput(
            period = "2027-01",
            contract =
                PayrollContract(
                    insuredKind = "01",
                    birthGroup = PayrollBirthGroup.AFTER_1959,
                    floorRow = 70,
                    professionGroup = 2,
                    accidentActivity = "62",
                ),
            basicPay = BigDecimal("3000.00"),
        )

    @Test
    fun `a payroll month of January 2027 is computed with the cap and rates of 2027`() {
        val totals = PayrollCalculator(payroll).compute(january).totals
        "${totals.employeeContributions}" shouldBe "330.72"
        "${totals.tax}" shouldBe "266.93"
        "${totals.net}" shouldBe "2402.35"
        "${totals.employerContributions}" shouldBe "454.08"
    }

    @Test
    fun `a civil servant in labour category two has the occupational fund and the three points more`() {
        val contract = january.contract.copy(insuredKind = "05", category = 2, floorRow = null, professionGroup = null)
        val computed = PayrollCalculator(payroll).compute(january.copy(contract = contract, basicPay = BigDecimal("2000.00")))
        computed.contributions.single { it.kind == "PROFESSIONAL" }.run { "$employerPercent $employer" } shouldBe "7 140.00"
        computed.contributions.single { it.kind == "SOCIAL" }.employerPercent shouldBe "13.92"
        payroll.verify(computed.topics).map { it.key } shouldNotContain "state_category_points"
    }

    @Test
    fun `the month says what it leaves out`() {
        val said = payroll.main.verify.map { it.key } + payroll.main.notChecked.map { it.key }
        said shouldContain "monthly_child_relief"
        said shouldContain "food_voucher_tax"
        said shouldNotContain "minimum_wage_source"
    }

    @Test
    fun `civil servants are on the split of an employment contract all year`() {
        listOf("EMPLOYEE", "STATE").forEach { group ->
            val rows =
                payroll.main.contributions.filter {
                    it.group.name == group && it.categories == null && it.insuredKinds == null && it.born?.name != "BEFORE_1960"
                }
            rows.sumOf { it.employer }.toPlainString() to rows.sumOf { it.employee }.toPlainString() shouldBe ("18.52" to "13.78")
        }
    }

    @Test
    fun `the tables are those of the budget act for 2027`() {
        payroll.tables.floors.size shouldBe 86
        payroll.tables.accidentRates.size shouldBe 87
        val month = YearMonth.of(2027, 1)
        payroll.floor(month, 33, 2)?.toPlainString() shouldBe "1069.00"
        payroll.floor(month, 85, 3)?.toPlainString() shouldBe "820.00"
        payroll.floor(YearMonth.of(2027, 12), 70, 9)?.toPlainString() shouldBe "660.00"
        payroll.accidentPercent(month, "96")?.toPlainString() shouldBe "0.5"
    }

    @Test
    fun `the payroll calendar and the holidays agree on every day of 2027`() {
        val holidays = packs.holidays(key)!!
        val calendar = payroll.calendar
        val off = calendar.daysOff.map { it.date }.toSet()
        (0L until 365L).map(LocalDate.of(2027, 1, 1)::plusDays).forEach { day ->
            val weekend = day.dayOfWeek == DayOfWeek.SATURDAY || day.dayOfWeek == DayOfWeek.SUNDAY
            (day to holidays.isWorkingDay(day)) shouldBe (day to !(weekend || day in off))
        }
    }

    private fun effective(
        rule: String,
        period: String,
    ): LocalDate {
        val date = DeadlineCalendar.occurrences(packs.deadlines(key)).single { it.rule.key == rule && it.period == period }
        return DeadlineCalendar.effective(date.due, date.rule.moves, packs.holidays(key))
    }

    @Test
    fun `every month of 2027 has its deadlines, moved to a working day`() {
        val all = DeadlineCalendar.occurrences(packs.deadlines(key))
        (1..12).forEach { month ->
            listOf("vat_return_monthly", "declaration_1_monthly", "contributions_payment_monthly").forEach { rule ->
                all.count { it.rule.key == rule && it.period == "2027-%02d".format(month) } shouldBe 1
            }
        }
        effective("vat_return_monthly", "2027-01") shouldBe LocalDate.of(2027, 2, 15)
        effective("contributions_payment_monthly", "2027-03") shouldBe LocalDate.of(2027, 4, 26)
        effective("vat_return_monthly", "2027-12") shouldBe LocalDate.of(2028, 1, 14)
        effective("property_tax_discount", "2027") shouldBe LocalDate.of(2027, 5, 31)
        effective("annual_personal_return", "2027") shouldBe LocalDate.of(2028, 5, 2)
    }

    @Test
    fun `the tax on food vouchers of 2027 is paid by the end of the next month`() {
        // ЗДДФЛ чл. 65, ал. 18; 28 February 2027 is a Sunday
        effective("food_voucher_tax_monthly", "2027-01") shouldBe LocalDate.of(2027, 3, 1)
        packs.deadlines(key).serviceKeysOf("food_voucher_tax_monthly") shouldBe listOf("payroll", "employer_annual_reports")
        packs.deadlines(PackPaths.of(2026)).deadline("food_voucher_tax_monthly") shouldBe null
    }

    @Test
    fun `the text on the property tax has the discount date of its own rule`() {
        val tax = packs.obligations(key).obligations.first { it.key == "property_tax" }
        effective("property_tax_discount", "2027") shouldBe LocalDate.of(2027, 5, 31)
        tax.note!!.byLanguage.getValue("bg") shouldContain "31 май 2027"
        tax.note!!.byLanguage.getValue("en") shouldContain "31 May 2027"
    }

    @Test
    fun `the fines of 2027 are in euro and the older ones are gone`() {
        val amounts = packs.deadlines(key).penalties.flatMap { it.amounts }
        amounts.none { it.validTo != null } shouldBe true
        val vat = packs.deadlines(key).penalty("vat_return_late")!!.amounts
        vat.first { "company" in it.entityKinds.orEmpty() }.max?.toPlainString() shouldBe "10000.00"
    }

    @Test
    fun `the obligations of a person carry the limits of 2027`() {
        val amounts = packs.obligations(key).amounts.associate { it.key to it.value?.toPlainString() }
        amounts["vat_turnover"] shouldBe "60000.00"
        amounts["uninsured_least"] shouldBe "26.40"
    }
}
