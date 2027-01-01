package bg.taxfiller.engine.corporate

import bg.taxfiller.engine.corporate.CorporateFixtures.codes
import bg.taxfiller.engine.corporate.CorporateFixtures.company
import bg.taxfiller.engine.corporate.CorporateFixtures.compute
import bg.taxfiller.engine.corporate.CorporateFixtures.money
import bg.taxfiller.engine.model.CorporateAdjustment
import bg.taxfiller.engine.model.CorporateAdvancesMade
import bg.taxfiller.engine.model.CorporateAsset
import bg.taxfiller.engine.model.CorporateDepreciation
import bg.taxfiller.engine.model.CorporateDirection
import bg.taxfiller.engine.model.CorporateDonation
import bg.taxfiller.engine.model.CorporateExpenseTaxInput
import bg.taxfiller.engine.model.CorporateInstalments
import bg.taxfiller.engine.model.CorporateInterest
import bg.taxfiller.engine.model.CorporateLossInput
import bg.taxfiller.engine.model.CorporateOpenDifference
import bg.taxfiller.engine.model.CorporatePersonalUse
import bg.taxfiller.engine.model.CorporateReturnInput
import bg.taxfiller.engine.model.CorporateSocialExpense
import bg.taxfiller.engine.model.CorporateSummary
import bg.taxfiller.engine.model.CorporateUseMethod
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.dataformat.yaml.YAMLFactory
import io.kotest.matchers.collections.shouldContain
import io.kotest.matchers.collections.shouldNotContain
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import org.junit.jupiter.api.DynamicTest
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestFactory
import java.time.LocalDate

/** TX13: returns computed by hand (`src/test/resources/golden-corporate`) and the rule of each step at its limits. */
class CorporateReturnTest {
    private val yaml = ObjectMapper(YAMLFactory()).findAndRegisterModules()

    @TestFactory
    fun `golden returns`(): List<DynamicTest> =
        requireNotNull(javaClass.getResourceAsStream("/golden-corporate/BG/2026/returns.yaml"))
            .use { yaml.readTree(it) }
            .map { case -> DynamicTest.dynamicTest(case.path("name").textValue()) { check(case) } }

    private fun check(case: JsonNode) {
        val computed = compute(yaml.treeToValue(case.path("input"), CorporateReturnInput::class.java))
        summary(computed.summary) shouldBe texts(case.path("summary"))
        computed.workingPaper.groupBy { it.key }.mapValues { (_, lines) -> "${lines.sumOf { it.amount }}" } shouldBe
            texts(case.path("lines"))
        computed.findings.map { it.code } shouldBe case.path("findings").map { it.textValue() }
    }

    private fun texts(node: JsonNode): Map<String, String> = node.properties().asSequence().associate { it.key to it.value.textValue() }

    private fun summary(s: CorporateSummary): Map<String, String> =
        mapOf(
            "accountingResult" to s.accountingResult,
            "increases" to s.increases,
            "decreases" to s.decreases,
            "taxResult" to s.taxResult,
            "taxProfit" to s.taxProfit,
            "taxLoss" to s.taxLoss,
            "lossUsed" to s.lossUsed,
            "tax" to s.tax,
            "annualTax" to s.annualTax,
            "advancesPaid" to s.advancesPaid,
            "toPay" to s.toPay,
            "overpaid" to s.overpaid,
            "expenseTax" to s.expenseTax,
            "interest" to s.interest,
            "totalDue" to s.totalDue,
        ).mapValues { "${it.value}" }

    private fun assets(vararg assets: CorporateAsset) =
        compute(company.copy(depreciation = CorporateDepreciation(money("0"), assets.toList())))

    @Test
    fun `tax depreciation keeps to the highest rate and to what is left of the value`() {
        val computed =
            assets(
                CorporateAsset("cap", "I", money("100000"), percent = money("10")),
                CorporateAsset("low", "VII", money("1000"), percent = money("5")),
                CorporateAsset("end", "II", money("1000"), accumulated = money("900")),
                CorporateAsset("old", "V", money("1000"), option = "electric", acquiredOn = LocalDate.of(2025, 12, 31)),
                CorporateAsset("right", "VI", money("900"), limitedYears = 2),
                CorporateAsset("long", "VI", money("900"), limitedYears = 9),
                CorporateAsset("unknown", "VI", money("900")),
            )
        computed.assets.map { "${it.ref} ${it.percent} ${it.depreciation} ${it.left}" } shouldBe
            listOf(
                "cap 4 4000.00 96000.00",
                "low 5 50.00 950.00",
                "end 30 100.00 0.00",
                "old 25 250.00 750.00",
                "right 33.33 300.00 600.00",
                "long 11.11 100.00 800.00",
                "unknown 0 0.00 900.00",
            )
        computed.findings.filter { it.ref != null }.map { "${it.ref} ${it.code.removePrefix("corporate.asset_")}" } shouldBe
            listOf("cap rate_above_cap", "old option_unproven", "unknown years_missing")
    }

    @Test
    fun `donations have a limit for each kind and one for all`() {
        val all =
            listOf(CorporateDonation("health_fund", money("60000")), CorporateDonation("listed", money("10000"))) +
                CorporateDonation("culture", money("15000"))
        // 50 000 + 10 000 + 15 000 = 75 000 of a profit of 100 000, but at most 65 000
        "${compute(company.copy(donations = all)).summary.increases}" shouldBe "20000.00"
        compute(company.copy(donations = listOf(CorporateDonation("listed", money("10000"))))).summary.increases.signum() shouldBe 0
        "${compute(company.copy(donations = listOf(CorporateDonation("other", money("70"))))).summary.increases}" shouldBe "70.00"
    }

    @Test
    fun `interest is recognised when the debt is at most three times the equity`() {
        val interest = CorporateInterest(money("400000"), averageDebt = money("300000"), averageEquity = money("100000"))
        compute(company.copy(interest = interest)).summary.increases.signum() shouldBe 0
        val more = compute(company.copy(interest = interest.copy(averageDebt = money("300001"))))
        // 400 000 - 0.75 x (100 000 + 400 000)
        "${more.summary.increases}" shouldBe "25000.00"
        "${more.differences.single().closing}" shouldBe "25000.00"
        val large =
            compute(company.copy(interest = CorporateInterest(money("3000001"), averageDebt = money("1"), averageEquity = money("1"))))
        codes(large.findings) shouldContain "interest_limit"
        large.blocked shouldBe true
    }

    @Test
    fun `the result before interest leaves out all interest, bank interest too`() {
        // ЗКПО чл. 43, ал. 1: profit 10 000 after 40 000 bank interest and 60 000 of the owner's loan; 0.75 x 110 000 is above 60 000
        val statements = company.statements.copy(income = money("210000"))
        val owner = CorporateInterest(money("60000"), averageDebt = money("400001"), averageEquity = money("100000"))
        val result = { interest: CorporateInterest -> compute(company.copy(statements = statements, interest = interest)) }
        val asked = result(owner.copy(allExpense = money("100000")))
        asked.summary.increases.signum() shouldBe 0
        codes(asked.findings) shouldNotContain "interest_total_missing"
        // without the figure only the loan is known: 60 000 - 0.75 x 70 000
        val unknown = result(owner)
        "${unknown.summary.increases}" shouldBe "7500.00"
        codes(unknown.findings) shouldContain "interest_total_missing"
    }

    @Test
    fun `the limit of three million counts every borrowing cost`() {
        val bank = CorporateInterest(money("0"), allExpense = money("3000000.01"))
        codes(compute(company.copy(interest = bank)).findings) shouldContain "interest_limit"
        codes(compute(company.copy(interest = bank.copy(income = money("0.01")))).findings) shouldNotContain "interest_limit"
    }

    private fun vouchers(publicDebts: Boolean?) =
        compute(
            company.copy(
                expenseTax =
                    CorporateExpenseTaxInput(
                        social = listOf(CorporateSocialExpense("food_vouchers", money("6135.60"), 60)),
                        publicDebts = publicDebts,
                    ),
            ),
        )

    @Test
    fun `food vouchers are free of tax only without enforceable public debts`() {
        // ЗКПО чл. 209а, ал. 1, т. 2 and чл. 214, ал. 3
        "${vouchers(true).summary.expenseTax}" shouldBe "613.56"
        vouchers(false).summary.expenseTax.signum() shouldBe 0
        "${vouchers(null).summary.expenseTax}" shouldBe "613.56"
        codes(vouchers(null).findings) shouldContain "expense_debts_unknown"
    }

    private fun use(use: CorporatePersonalUse) =
        "${compute(
            company.copy(expenseTax = CorporateExpenseTaxInput(personalUse = listOf(use), taxedByCompany = true)),
        ).summary.expenseTax}"

    @Test
    fun `private use of real estate is split by area or hours, and another asset by a documented share`() {
        // ЗКПО чл. 215а, ал. 3: a flat used wholly by the manager; ал. 4: 20 percent or a documented share
        val home = CorporatePersonalUse("real_estate", money("10000"), CorporateUseMethod.UNITS, privateUnits = 80, totalUnits = 80)
        use(home) shouldBe "300.00"
        use(home.copy(privateUnits = 20)) shouldBe "75.00"
        val laptop = CorporatePersonalUse("other_asset", money("10000"))
        use(laptop) shouldBe "60.00"
        use(laptop.copy(method = CorporateUseMethod.UNITS, privateUnits = 1, totalUnits = 10)) shouldBe "30.00"
    }

    @Test
    fun `one line for several people cannot show that nobody passed the limit`() {
        // ЗКПО чл. 213, ал. 2: 50.00 for one person and 10.00 for another is 19.32 taxable, pooled it is nothing
        val social = { months: Int ->
            CorporateExpenseTaxInput(social = listOf(CorporateSocialExpense("insurance", money("60"), months)), publicDebts = false)
        }
        codes(compute(company.copy(expenseTax = social(2))).findings) shouldContain "expense_pooled"
        codes(compute(company.copy(expenseTax = social(1))).findings) shouldNotContain "expense_pooled"
    }

    @Test
    fun `a hidden distribution tells of the five percent and its date`() {
        val hidden = CorporateAdjustment("HIDDEN_DISTRIBUTION", CorporateDirection.INCREASE, money("10000"))
        val finding = compute(company.copy(adjustments = listOf(hidden))).findings.first { it.code == "corporate.hidden_distribution" }
        finding.text.byLanguage.getValue("bg") shouldContain "5 на сто"
        finding.text.byLanguage.getValue("en") shouldContain "5 percent"
        finding.legalRef.orEmpty() shouldContain "чл. 65, ал. 3"
    }

    @Test
    fun `losses go oldest first up to the profit, and what is left follows the rule from 2027`() {
        val losses = listOf(CorporateLossInput(2025, money("90000")), CorporateLossInput(2022, money("30000")))
        val computed = compute(company.copy(losses = losses + CorporateLossInput(2024, money("50"), foreign = true)))
        computed.summary.taxResult.signum() shouldBe 0
        computed.losses.map { "${it.year} ${it.used} ${it.left} ${it.usableUntil}" } shouldBe
            listOf("2022 30000.00 0.00 null", "2024 0.00 50.00 null", "2025 70000.00 20000.00 2035")
        codes(computed.findings) shouldContain "loss_foreign"
        val wrong = compute(company.copy(losses = listOf(CorporateLossInput(2025, money("1"), money("2")))))
        codes(wrong.findings) shouldContain "loss_overdrawn"
    }

    @Test
    fun `a temporary difference cannot be taken back beyond what was open`() {
        val back = CorporateAdjustment("PROVISIONS", CorporateDirection.DECREASE, money("500"))
        val open = listOf(CorporateOpenDifference("PROVISIONS", money("400")))
        val computed = compute(company.copy(adjustments = listOf(back), openDifferences = open))
        "${computed.differences.single().closing}" shouldBe "-100.00"
        codes(computed.findings) shouldContain "difference_overdrawn"
    }

    @Test
    fun `an exemption or a choice that is not proven is a finding`() {
        val insurance = CorporateSocialExpense("insurance", money("100"), 10)
        val car = CorporatePersonalUse("vehicle", money("1000"))
        val unknown = compute(company.copy(expenseTax = CorporateExpenseTaxInput(social = listOf(insurance), personalUse = listOf(car))))
        // 10% of 100 without the exemption and 3% of half the cost of the car
        "${unknown.summary.expenseTax}" shouldBe "25.00"
        codes(unknown.findings) shouldBe listOf("expense_debts_unknown", "expense_choice_missing", "advances_missing")
        val income =
            CorporateExpenseTaxInput(social = listOf(insurance), personalUse = listOf(car), publicDebts = false, taxedByCompany = false)
        val computed = compute(company.copy(expenseTax = income))
        computed.summary.expenseTax.signum() shouldBe 0
        codes(computed.findings) shouldContain "expense_taxed_as_income"
    }

    private fun interest(
        profit: String,
        advances: CorporateAdvancesMade,
    ) = compute(company.copy(statements = company.statements.copy(income = money(profit), expenses = money("0")), advances = advances))

    @Test
    fun `interest for a low forecast as in the handbook of the tax authority`() {
        val monthly = CorporateAdvancesMade(CorporateInstalments.MONTHLY, money("120000"), money("120000"))
        interest("1300000", monthly).interest shouldBe null
        "${interest("1620000", monthly).interest?.base}" shouldBe "12000.00"
        val quarterly = CorporateAdvancesMade(CorporateInstalments.QUARTERLY, money("75000"), money("75000"))
        val computed = interest("1300000", quarterly)
        "${computed.interest?.base} ${computed.interest?.days} ${computed.interest?.amount}" shouldBe "3750.00 260 null"
        codes(computed.findings) shouldBe listOf("interest_rate_missing")
        interest("1300000", quarterly.copy(voluntary = true)).interest shouldBe null
    }

    @Test
    fun `the terms are those of the deadline rules`() {
        val expense = CorporateExpenseTaxInput(representative = money("10"))
        compute(company.copy(expenseTax = expense)).due.map { "${it.ruleKey} ${it.due}" } shouldBe
            listOf("annual_corporate_return 2027-06-30", "annual_corporate_tax_payment 2027-06-30", "expense_tax_annual 2027-06-30")
        compute(company.copy(entityKind = "sole_trader")).due.map { "${it.ruleKey} ${it.due}" } shouldBe
            listOf("annual_return_sole_trader 2027-06-30")
    }
}
