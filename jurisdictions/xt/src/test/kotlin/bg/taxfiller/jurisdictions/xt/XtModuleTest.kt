package bg.taxfiller.jurisdictions.xt

import bg.taxfiller.jurisdiction.CalculationInput
import bg.taxfiller.jurisdiction.CaseDocumentItem
import bg.taxfiller.jurisdiction.ChannelOffer
import bg.taxfiller.jurisdiction.CountryCode
import bg.taxfiller.jurisdiction.EstimateRequest
import bg.taxfiller.jurisdiction.FieldProblem
import bg.taxfiller.jurisdiction.IdentifierCheck
import bg.taxfiller.jurisdiction.IdentifierKind
import bg.taxfiller.jurisdiction.IssueSeverity
import bg.taxfiller.jurisdiction.JurisdictionKey
import bg.taxfiller.jurisdiction.JurisdictionRegistry
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.math.BigDecimal

/** CY21: the fictional test country's adapter, found through the registry and driven with its own pack. */
class XtModuleTest {
    private val key = JurisdictionKey.of("XT", 2026)
    private val registry = JurisdictionRegistry.load(countries = setOf(CountryCode.of("XT")))
    private val pack = XtTestPack

    private fun compute(input: CalculationInput) = registry.calculator(key).calculate(pack, input).computation

    @Test
    fun `the registry finds XT through META-INF services, and the pack's adapter requirement is met`() {
        registry.countries() shouldBe listOf(CountryCode.of("XT"))
        registry.moduleFor(pack.header).adapterId shouldBe "xt"
        pack.header.currency.currencyCode shouldBe "XTS"
    }

    @Test
    fun `the tax is a flat rate of the wages from the answers, in the pack's currency`() {
        val c = compute(CalculationInput(answers = mapOf("W1" to "yes", "W2" to "12345.55", "W3" to "1000")))
        c.currency.currencyCode shouldBe "XTS"
        c.summary.taxDue shouldBe BigDecimal("1234.56")
        c.summary.balance shouldBe BigDecimal("234.56")
        c.steps.map { it.id } shouldBe listOf("wages", "tax_due", "withheld", "balance")
        c.steps[1].legalRef shouldBe "XT Income Tax Act, s. 1 (fictional)"
        c.issues.shouldBeEmpty()
        val document = c.document as XtReturn
        document.formRows.map { it.value } shouldBe listOf("12345.55", "1234.56", "1000.00", "234.56")
    }

    @Test
    fun `documents win over the answers, and withholding above the wages is an error`() {
        val items =
            listOf(
                CaseDocumentItem("a", XtCalculator.DOC_TYPE, fields = mapOf("gross_wages" to "100.00", "tax_withheld" to "150.00")),
            )
        val c = compute(CalculationInput(answers = mapOf("W1" to "yes", "W2" to "999999"), items = items))
        c.summary.taxDue shouldBe BigDecimal("10.00")
        c.summary.balance shouldBe BigDecimal("-140.00")
        c.issues.single().severity shouldBe IssueSeverity.ERROR
        c.issues.single().refs shouldBe listOf("item:a")
        c.issues
            .single()
            .text
            .inLanguage("en") shouldBe "The tax withheld is more than the wages."
    }

    @Test
    fun `the estimate is a synthetic case of the pack's own questions, and the band is a pack parameter`() {
        val calculator = registry.calculator(key)
        calculator.estimate(pack, EstimateRequest()).answers shouldBe mapOf("W1" to "no")
        val case = calculator.estimate(pack, EstimateRequest(amounts = mapOf("employmentTaxable" to BigDecimal("500"))))
        compute(case).summary.taxDue shouldBe BigDecimal("50.00")
        calculator.parameter(pack, "estimate.band_percent", null)!!.value shouldBe BigDecimal("5")
        calculator.parameter(pack, "nothing", null) shouldBe null
        calculator.missing(pack, case).shouldBeEmpty()
    }

    @Test
    fun `the form filler gives the rows of form yaml`() {
        val c = compute(CalculationInput(answers = mapOf("W1" to "yes", "W2" to "1000")))
        val form = registry.formFiller(key).fill(pack, c, emptyMap())
        form.formId shouldBe "XT-1"
        form.rows.map { it.code to it.value } shouldBe
            listOf("1" to BigDecimal("1000.00"), "2" to BigDecimal("100.00"), "3" to BigDecimal("0.00"), "4" to BigDecimal("100.00"))
    }

    @Test
    fun `a refund is filed electronically only`() {
        val channels = registry.filingChannels(key)
        channels.offer(pack, mapOf("balance" to "-1.00")) shouldBe
            ChannelOffer(listOf("electronic"), XtFilingChannels.REFUND_ELECTRONIC_ONLY)
        channels.offer(pack, mapOf("balance" to "1.00")).channels shouldBe listOf("electronic", "paper")
        channels.offer(pack, emptyMap()).restrictionReason shouldBe null
    }

    @Test
    fun `the personal number has a weighted check digit, and the details rules use it`() {
        val validator = registry.identifierValidators(key, IdentifierKind.PERSONAL_ID).single()
        val body = "12345"
        val valid = body + XtIdentifier.checkDigit(body)
        validator.check("123 45${XtIdentifier.checkDigit(body)}") shouldBe IdentifierCheck.Valid(valid)
        validator.check(body + (XtIdentifier.checkDigit(body) + 1) % 10) shouldBe IdentifierCheck.Invalid("invalid_checksum")
        validator.check("12a456") shouldBe IdentifierCheck.Invalid("invalid_format")
        val rules = registry.detailsRules(key)
        rules.validate(pack, mapOf("personalId" to valid)).shouldBeEmpty()
        rules.validate(pack, mapOf("personalId" to "000001")) shouldBe listOf(FieldProblem("personalId", "invalid_personal_id"))
        rules.validate(pack, emptyMap()).shouldBeEmpty()
    }
}
