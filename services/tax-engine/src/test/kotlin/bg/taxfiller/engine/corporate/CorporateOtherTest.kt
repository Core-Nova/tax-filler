package bg.taxfiller.engine.corporate

import bg.taxfiller.engine.corporate.CorporateFixtures.codes
import bg.taxfiller.engine.corporate.CorporateFixtures.money
import bg.taxfiller.engine.model.CorporateAdvancesInput
import bg.taxfiller.engine.model.CorporateDistribution
import bg.taxfiller.engine.model.CorporateInstalments
import bg.taxfiller.engine.model.CorporatePayment
import bg.taxfiller.engine.model.CorporateSizeInput
import bg.taxfiller.engine.model.CorporateWithholdingInput
import bg.taxfiller.engine.model.CorporateYearEnd
import bg.taxfiller.engine.rules.corporate.CorporateAdvancesCalculator
import bg.taxfiller.engine.rules.corporate.CorporateSizeCalculator
import bg.taxfiller.engine.rules.corporate.CorporateWithholdingCalculator
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.time.LocalDate

/** TX13: advance instalments, withholding tax and the size category at their limits. */
class CorporateOtherTest {
    private val pack = CorporateFixtures.pack
    private val dates = CorporateFixtures.dates

    private fun advances(input: CorporateAdvancesInput) = CorporateAdvancesCalculator(pack, dates).compute(input)

    private fun forecast(netSales: String?) = CorporateAdvancesInput("company", money("120000"), netSales?.let(::money))

    @Test
    fun `net sales of two years ago decide the instalments`() {
        val kinds = listOf("0", "153387.56", "153387.57", "1533875.64", "1533875.65").map { advances(forecast(it)).kind?.name }
        kinds shouldBe listOf("NONE", "NONE", "QUARTERLY", "QUARTERLY", "MONTHLY")
        val quarterly = advances(forecast("200000"))
        quarterly.instalments.map { "${it.period} ${it.amount} ${it.due.due}" } shouldBe
            listOf("2026-Q1 3000.00 2026-04-15", "2026-Q2 3000.00 2026-07-15", "2026-Q3 3000.00 2026-12-01")
        "${quarterly.total} ${quarterly.declaration?.due}" shouldBe "9000.00 2026-04-15"
        val monthly = advances(forecast("2000000"))
        monthly.instalments.size shouldBe 12
        monthly.instalments.map { "${it.amount}" }.toSet() shouldBe setOf("1000.00")
        monthly.instalments.map { "${it.due.due}" }.let { listOf(it[0], it[2], it[3], it[10], it[11]) } shouldBe
            listOf("2026-04-15", "2026-04-15", "2026-04-15", "2026-11-15", "2026-12-01")
    }

    @Test
    fun `a new company makes none unless it chose to, and a missing figure is asked for`() {
        val fresh = forecast(null).copy(foundedYear = 2025)
        advances(fresh).kind shouldBe CorporateInstalments.NONE
        advances(fresh.copy(voluntary = true, expectedProfit = money("900000"))).let {
            it.kind shouldBe CorporateInstalments.QUARTERLY
            it.review?.changeAdvised shouldBe false
        }
        codes(advances(fresh.copy(reorganised = true)).findings) shouldBe listOf("advance_sales_missing")
        advances(forecast(null).copy(foundedYear = 2024)).kind shouldBe null
        codes(advances(forecast("1").copy(voluntary = true)).findings) shouldBe listOf("advance_not_voluntary")
    }

    @Test
    fun `a forecast that became too low asks for a change`() {
        // tax 20 000: 0.75 x 20 000 - 1.25 x 9 000 = 3 750
        val low = advances(forecast("200000").copy(expectedProfit = money("200000")))
        "${low.review?.interestBase} ${low.review?.changeBy?.due}" shouldBe "3750.00 2026-11-15"
        codes(low.findings) shouldBe listOf("advance_forecast_low")
        advances(forecast("200000").copy(expectedProfit = money("150000"))).findings.shouldBeEmpty()
        "${advances(forecast("200000").copy(entityKind = "sole_trader")).forecastTax}" shouldBe "18000.00"
    }

    private fun withholding(
        vararg payments: CorporatePayment,
        distribution: CorporateDistribution? = null,
    ) = CorporateWithholdingCalculator(pack, dates).compute(CorporateWithholdingInput(payments.toList(), distribution))

    private fun payment(
        kind: String,
        amount: String = "10000",
    ) = CorporatePayment(kind, kind, LocalDate.of(2026, 5, 20), money(amount))

    @Test
    fun `dividends are taxed by who gets them, in the quarter of the decision`() {
        val computed =
            withholding(
                payment("dividend_individual"),
                payment("dividend_eu_company"),
                payment("dividend_foreign_company").copy(date = LocalDate.of(2026, 12, 31)),
                distribution = CorporateDistribution(money("30000"), statementsAdopted = true, decisionMinuted = true),
            )
        computed.payments.map { "${it.percent} ${it.tax} ${it.net}" } shouldBe
            listOf("5 500.00 9500.00", "0 0.00 10000.00", "5 500.00 9500.00")
        computed.periods.map { p -> "${p.period} ${p.tax} ${p.due.map { "${it.due}" }}" } shouldBe
            listOf("2026-Q2 500.00 [2026-07-31, 2026-07-31]", "2026-Q4 500.00 [2027-01-31, 2027-01-31]")
        computed.findings.shouldBeEmpty()
    }

    @Test
    fun `a distribution without its conditions blocks`() {
        codes(withholding(payment("dividend_individual")).findings) shouldBe listOf("distribution_missing")
        val facts = CorporateDistribution(money("9999.99"), statementsAdopted = false, decisionMinuted = false)
        val computed = withholding(payment("dividend_individual"), distribution = facts)
        codes(computed.findings) shouldBe listOf("statements_not_adopted", "decision_not_minuted", "profit_too_low")
        computed.blocked shouldBe true
    }

    @Test
    fun `a treaty rate needs proof, and a request above the yearly sum`() {
        val treaty = payment("foreign_royalties").copy(treatyPercent = money("5"), residenceProof = true, yearTotal = money("255645.94"))
        withholding(treaty).let {
            "${it.tax} ${it.payments.single().treatyApplied}" shouldBe "500.00 true"
            it.findings.shouldBeEmpty()
        }
        codes(withholding(treaty.copy(yearTotal = money("255645.95"))).findings) shouldBe listOf("treaty_request")
        withholding(treaty.copy(residenceProof = false)).let {
            "${it.tax}" shouldBe "1000.00"
            codes(it.findings) shouldBe listOf("treaty_no_proof")
        }
        codes(withholding(treaty.copy(treatyPercent = money("12"))).findings) shouldBe listOf("treaty_not_lower")
        codes(withholding(payment("related_eu_interest_royalties")).findings) shouldBe listOf("payment_conditions")
    }

    @Test
    fun `treaty relief without a request is declared by 31 March, and with one it is not`() {
        // ДОПК чл. 142, ал. 5
        val treaty = payment("foreign_royalties", "20000").copy(treatyPercent = money("5"), residenceProof = true)
        withholding(treaty.copy(yearTotal = money("20000"))).yearly.map { "${it.ruleKey} ${it.due}" } shouldBe
            listOf("treaty_relief_declaration 2027-03-31")
        withholding(treaty.copy(yearTotal = money("255645.95"))).yearly.shouldBeEmpty()
        withholding(treaty.copy(residenceProof = false)).yearly.shouldBeEmpty()
        withholding(payment("foreign_royalties")).yearly.shouldBeEmpty()
    }

    @Test
    fun `a hidden distribution is taxed at five percent in its quarter and needs no decision`() {
        // ЗДДФЛ чл. 38, ал. 3 and чл. 65, ал. 3
        val computed = withholding(payment("hidden_distribution"))
        "${computed.tax}" shouldBe "500.00"
        computed.periods
            .single()
            .due
            .map { "${it.due}" } shouldBe listOf("2026-07-31", "2026-07-31")
        computed.findings.shouldBeEmpty()
    }

    private fun end(
        year: Int,
        assets: String,
        netSales: String,
        staff: Int,
    ) = CorporateYearEnd(year, money(assets), money(netSales), staff)

    private fun size(input: CorporateSizeInput) = CorporateSizeCalculator(pack).compute(input)

    @Test
    fun `a category changes after two years in a row, from the third`() {
        val micro = end(2024, "450000", "900000", 10)
        val small = end(2025, "450001", "900001", 10)
        val computed = size(CorporateSizeInput("company", listOf(micro, small, small.copy(year = 2026))))
        computed.years.map { "${it.year} ${it.ownCategory} ${it.category}" } shouldBe
            listOf("2024 micro micro", "2025 small micro", "2026 small micro")
        computed.category shouldBe "micro"
        computed.nextYearCategory shouldBe "small"
        val back = size(CorporateSizeInput("company", listOf(small, micro.copy(year = 2026)), category = "small"))
        "${back.category} ${back.nextYearCategory}" shouldBe "small small"
        back.findings.shouldBeEmpty()
    }

    @Test
    fun `two years in two other categories take the category of the last one`() {
        // ЗСч чл. 20, ал. 2
        val small = end(2024, "450001", "900001", 10)
        val medium = end(2025, "5000001", "10000001", 50)
        val current = end(2026, "1", "1", 1)
        val up = size(CorporateSizeInput("company", listOf(small, medium, current), category = "micro"))
        "${up.category} ${up.audit.required}" shouldBe "medium true"
        val down = listOf(medium.copy(year = 2023), small, current.copy(year = 2025), current)
        size(CorporateSizeInput("company", down, category = "medium")).category shouldBe "micro"
    }

    @Test
    fun `the audit test of a small, a medium and a public-benefit entity`() {
        val small = end(2026, "2050001", "4100000", 50)
        size(CorporateSizeInput("company", listOf(small), "small")).audit.required shouldBe false
        size(CorporateSizeInput("company", listOf(small.copy(staff = 51)), "small")).audit.let {
            it.required shouldBe true
            it.passed shouldBe listOf("assets", "staff")
        }
        size(CorporateSizeInput("company", listOf(small), "medium")).audit.required shouldBe true
        val benefit = CorporateSizeInput("association", listOf(end(2026, "1", "1", 1)), "micro", publicBenefit = true)
        codes(size(benefit).findings) shouldBe listOf("size_financing_missing")
        size(benefit.copy(financingReceived = money("510000.01"))).audit.required shouldBe true
        size(benefit.copy(publicBenefit = false)).audit.required shouldBe false
        // ЗСч чл. 37, ал. 5: always, whatever the figures
        size(benefit.copy(financingReceived = money("0"), adoptionMediation = true)).audit.required shouldBe true
        size(benefit.copy(publicBenefit = false, adoptionMediation = true)).audit.required shouldBe false
    }

    @Test
    fun `a small sole trader prepares only a profit and loss account`() {
        val trader = CorporateSizeInput("sole_trader", listOf(end(2026, "1000", "130000", 1)), "micro")
        size(trader).prepares shouldBe pack.parts.sizes.simplified.prepares
        size(trader.copy(years = listOf(end(2026, "1000", "130000.01", 1)))).prepares shouldBe
            pack.parts.sizes.sizes
                .first()
                .prepares
    }

    @Test
    fun `a sole trader without an audit publishes nothing, whatever the sales`() {
        // ЗСч чл. 38, ал. 9, т. 1
        val trader = CorporateSizeInput("sole_trader", listOf(end(2026, "1000", "200000", 1)), "micro")
        size(trader).publishes shouldBe pack.parts.sizes.simplified.publishes
        size(trader.copy(category = "medium")).publishes shouldBe
            pack.parts.sizes.sizes
                .first { it.category == "medium" }
                .publishes
        size(trader.copy(entityKind = "company")).publishes shouldBe
            pack.parts.sizes.sizes
                .first()
                .publishes
    }
}
