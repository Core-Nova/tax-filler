package bg.taxfiller.engine

import bg.taxfiller.engine.rules.DeadlineCalendar
import bg.taxfiller.engine.rules.DeadlinePack
import bg.taxfiller.engine.rules.HolidayCalendar
import bg.taxfiller.engine.rules.PackPaths
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import org.junit.jupiter.api.Test
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.CsvSource
import java.math.BigDecimal
import java.time.LocalDate

/** TX02: the shapes a rule may have beyond "months after its period", the event terms, and the 2026 rows that use them. */
class DeadlineShapesTest {
    private val pack = DeadlinePack.load(PackPaths.of(2026))
    private val calendar = HolidayCalendar.load(PackPaths.of(2026))

    private fun dates(key: String): List<String> =
        DeadlineCalendar.occurrences(pack).filter { it.rule.key == key }.map { "${it.period} ${it.due}" }

    private fun reason(yaml: String): String = shouldThrow<IllegalArgumentException> { DeadlinePack.parse(yaml) }.message!!

    @Test
    fun `the monthly advance instalments of a year are due as the act lists them`() {
        // ЗКПО чл. 90: January to March by 15 April, April to November by the 15th of the month, December by the 1st
        dates("corporate_advance_monthly_q1") shouldContainExactly listOf("2026-01 2026-04-15", "2026-02 2026-04-15", "2026-03 2026-04-15")
        dates("corporate_advance_monthly").first() shouldBe "2026-04 2026-04-15"
        dates("corporate_advance_monthly").last() shouldBe "2026-11 2026-11-15"
        dates("corporate_advance_monthly_december") shouldContainExactly listOf("2026-12 2026-12-01")
        dates("corporate_advance_quarterly") shouldContainExactly listOf("2026-Q1 2026-04-15", "2026-Q2 2026-07-15")
        dates("corporate_advance_quarterly_q3") shouldContainExactly listOf("2026-Q3 2026-12-01")
    }

    @Test
    fun `tax withheld on request in the fourth quarter is due by 31 January, only when it was asked for`() {
        // ЗДДФЛ чл. 65, ал. 13 and чл. 56, ал. 1; 31 January 2027 is a Sunday
        dates("payer_tax_declaration_quarterly").map { it.substringBefore(' ') } shouldContainExactly
            listOf("2026-Q1", "2026-Q2", "2026-Q3")
        dates("payer_tax_declaration_q4") shouldContainExactly listOf("2026-Q4 2027-01-31")
        val rule = pack.deadline("payer_tax_declaration_q4")!!
        DeadlineCalendar.effective(LocalDate.parse("2027-01-31"), rule.moves, calendar) shouldBe LocalDate.parse("2027-02-01")
        rule.conditions.single().fact shouldBe "withholding_requested_q4"
        pack.facts.single { it.key == "withholding_requested_q4" }.perPeriod shouldBe true
        pack.serviceKeysOf(rule.key) shouldContainExactly listOf("civil_contracts", "withholding_tax")
    }

    @Test
    fun `treaty relief applied without a request is declared by 31 March`() {
        // ДОПК чл. 142, ал. 5
        dates("treaty_relief_declaration") shouldContainExactly listOf("2026 2027-03-31")
        pack.serviceKeysOf("treaty_relief_declaration") shouldContainExactly listOf("withholding_tax")
    }

    @Test
    fun `the terms name the article that sets them`() {
        pack.event("audit_act_appeal")!!.legalRef shouldBe "ДОПК чл. 152, ал. 1"
        pack.event("work_accident_report")!!.run {
            term.workingDays shouldBe 3
            legalRef shouldContain "КСО чл. 57, ал. 1"
        }
    }

    @Test
    fun `yearly rules may count from the end of the year before, and dates may be fixed`() {
        dates("corporate_advance_declaration") shouldContainExactly listOf("2026 2026-04-15")
        dates("property_tax_first_instalment") shouldContainExactly listOf("2026 2026-06-30")
        dates("patent_tax_declaration") shouldContainExactly listOf("2026 2026-01-31")
        dates("patent_tax_instalment") shouldContainExactly
            listOf("2026-Q1 2026-01-31", "2026-Q2 2026-04-30", "2026-Q3 2026-07-31", "2026-Q4 2026-10-31")
        dates("articles_in_euro") shouldContainExactly listOf("2026 2028-12-31")
    }

    @Test
    fun `no activity is declared once and never by a sole trader, who has his own yearly dates`() {
        val rule = pack.deadline("no_activity_declaration")!!
        rule.once shouldBe true
        rule.conditions.single().fact shouldBe "first_inactive_year"
        pack.entityKindsOf("no_activity_declaration") shouldContainExactly listOf("company", "association")
        pack.entityKindsOf("advance_tax_quarterly") shouldContainExactly listOf("person")
        pack.entityKindsOf("declaration_6_self_insured_annual") shouldContainExactly listOf("person")
        pack.entityKindsOf("declaration_6_self_insured_annual_trader") shouldContainExactly listOf("sole_trader")
        dates("annual_return_sole_trader") shouldContainExactly listOf("2026 2027-06-30")
        dates("declaration_6_self_insured_annual") shouldContainExactly listOf("2026 2027-04-30")
    }

    @ParameterizedTest
    @CsvSource(
        "vat_registration_application,2026-06-01,2026-06-08,2026-06-08",
        "vat_registration_services,2026-06-14,2026-06-07,2026-06-07",
        "manager_resignation,2026-01-31,2026-02-28,2026-03-02",
        "property_declaration,2026-12-31,2027-02-28,2027-03-01",
        "inheritance_declaration,2026-10-30,2027-04-30,2027-05-05",
        "vehicle_declaration,2026-03-01,2026-05-01,2026-05-04",
        "vehicle_inherited_declaration,2026-03-01,2026-09-01,2026-09-01",
        "employment_record_change,2026-01-28,2026-01-31,2026-01-31",
        "employment_record_before_start,2026-01-05,2026-01-04,2026-01-04",
        "bnb_declaration,2026-12-10,2027-01-06,2027-01-06",
        "intrastat_first_declaration,2026-05-03,2026-06-20,2026-06-22",
        "uninsured_declaration_7,2026-03-02,2026-04-25,2026-04-27",
        "deceased_declaration_1,2026-04-07,2026-10-31,2026-11-02",
        "a1_expiry,2026-08-01,2026-08-01,2026-08-01",
        "letter_response,2026-08-01,2026-08-01,2026-08-03",
    )
    fun `event terms`(
        key: String,
        event: String,
        statutory: String,
        effective: String,
    ) {
        val end = DeadlineCalendar.termEnd(pack.event(key)!!, LocalDate.parse(event), calendar)
        end.statutory.toString() shouldBe statutory
        end.effective.toString() shouldBe effective
    }

    @Test
    fun `a term in working days cannot be counted without a calendar`() {
        shouldThrow<IllegalArgumentException> {
            DeadlineCalendar.termEnd(pack.event("bnb_declaration")!!, LocalDate.parse("2026-12-10"), null)
        }.message shouldContain "holidays.yaml"
    }

    @Test
    fun `a fine for a return of 2026 has the amounts of 2027, one for a VAT return of June 2026 does not`() {
        val late = pack.penalty("annual_return_late")!!
        late.rangeOn(LocalDate.parse("2026-12-31")).max shouldBe BigDecimal("255.65")
        late.rangeOn(LocalDate.parse("2027-01-01")).max shouldBe BigDecimal("500.00")
        // no amount in force in 2026 is known: the later one, and the entity's, not the manager's
        val corporate = pack.penalty("corporate_return_late")!!.rangeOn(LocalDate.parse("2026-12-31"))
        corporate.min shouldBe BigDecimal("500.00")
        corporate.max shouldBe BigDecimal("3000.00")
    }

    @Test
    fun `every text of the pack has both languages`() {
        pack.texts().filter { (_, text) -> text.problems("x", listOf("bg", "en")).isNotEmpty() }.shouldBeEmpty()
    }

    @Test
    fun `a bad new shape is refused with the reason`() {
        val due = "due: { monthsAfterPeriod: 1, day: 14 }"
        reason(GOOD.replace(due, "due: { monthsAfterPeriod: 0, day: 14 }")) shouldContain "say duringPeriod"
        reason(GOOD.replace(due, "due: { from: year_before, monthsAfterPeriod: 1, day: 14 }")) shouldContain "only with period year"
        reason(GOOD.replace(due, "$due\n    dates: ['01-31']")) shouldContain "either due or dates"
        reason(GOOD.replace(due, "months: [1, 2]")) shouldContain "either due or dates"
        reason(GOOD.replace(due, "months: [1, 2]\n    dates: ['03-31']")) shouldContain "one per period"
        reason(GOOD.replace(due, "months: [1, 2]\n    dates: ['03-31', '31.03']")) shouldContain "MM-DD"
        reason(GOOD.replace(due, "months: [1]\n    dates: ['02-30']")) shouldContain "no such date"
        reason(GOOD.replace(due, "$due\n    months: [13]")) shouldContain "distinct numbers 1 to 12"
        reason(GOOD.replace(due, "$due\n    conditions: [{ fact: colour, op: eq, value: red }]")) shouldContain "unknown fact 'colour'"
        reason(GOOD.replace(due, "$due\n    conditions: [{ fact: sales, op: like, value: '1' }]")) shouldContain "unknown comparison"
        reason(GOOD.replace(due, "$due\n    conditions: [{ fact: sales, op: gt, value: many }]")) shouldContain "does not fit"
        reason(GOOD.replace(due, "$due\n    conditions: [{ fact: active, op: gt, value: 'true' }]")) shouldContain "does not fit"
        reason(GOOD.replace("term: { days: 7 }", "term: { days: 7, months: 1 }")) shouldContain "exactly one of"
        reason(GOOD.replace("term: { days: 7 }", "term: { given: true, before: true }")) shouldContain "before only with"
        reason(GOOD.replace("events: [change]", "events: [other]")) shouldContain "unknown event 'other'"
        reason(GOOD.replace(", events: [change]", "")) shouldContain "event change is in no obligation"
        DeadlinePack
            .parse(GOOD)
            .event("change")!!
            .term.days shouldBe 7
    }

    private companion object {
        val GOOD =
            """
            taxYear: 2026
            currency: EUR
            facts:
              - { key: sales, type: money, title: { bg: 'п', en: 's' } }
              - { key: active, type: boolean, title: { bg: 'д', en: 'a' } }
            deadlines:
              - key: vat
                title: { bg: 'ДДС', en: 'VAT' }
                period: month
                due: { monthsAfterPeriod: 1, day: 14 }
                legalRef: 'Art. 1'
            events:
              - { key: change, title: { bg: 'п', en: 'c' }, event: { bg: 'д', en: 'd' }, term: { days: 7 }, legalRef: 'Art. 2' }
            obligations:
              - { serviceKey: vat_monthly, entityKinds: [company], deadlines: [vat], events: [change] }
            """.trimIndent()
    }
}
