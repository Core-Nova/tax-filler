package bg.taxfiller.jurisdictions.bg

import bg.taxfiller.jurisdiction.CalculationInput
import bg.taxfiller.jurisdiction.CaseDocumentItem
import bg.taxfiller.jurisdiction.CountryCode
import bg.taxfiller.jurisdiction.EstimateRequest
import bg.taxfiller.jurisdiction.IdentifierCheck
import bg.taxfiller.jurisdiction.IdentifierKind
import bg.taxfiller.jurisdiction.JurisdictionKey
import bg.taxfiller.jurisdiction.JurisdictionNotSupportedException
import bg.taxfiller.jurisdiction.JurisdictionRegistry
import bg.taxfiller.jurisdiction.MissingKind
import bg.taxfiller.jurisdictions.bg.model.Computation
import bg.taxfiller.jurisdictions.bg.testing.Synthetic
import bg.taxfiller.jurisdictions.bg.y2026.Cases
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import io.kotest.matchers.types.shouldBeInstanceOf
import org.junit.jupiter.api.Test
import java.math.BigDecimal

/** CY04: the BG adapter as services see it, through the registry and the neutral interfaces only. */
class BgModuleTest {
    private val registry = JurisdictionRegistry.load(countries = setOf(CountryCode.of("BG")))
    private val key = JurisdictionKey.of("BG", 2026)
    private val pack = TestPacks.bg2026
    private val synthetic = Synthetic()

    @Test
    fun `the registry finds the BG adapter through ServiceLoader and it serves the 2025 and 2026 packs`() {
        val module = registry.moduleFor(pack.header)
        module.shouldBeInstanceOf<BgModule>()
        module.adapterId shouldBe "bg"
        module.taxYears shouldBe 2025..2026
        registry.moduleFor(TestPacks.bg2025.header) shouldBe module
        shouldThrow<JurisdictionNotSupportedException> { registry.module(JurisdictionKey.of("BG", 2024)) }
    }

    @Test
    fun `the neutral computation carries the pack's facts and the full BG computation as its document`() {
        val input = Cases.employee("20000.00", "2000.00")
        val result = registry.calculator(key).calculate(pack, input)
        val c = result.computation
        val bg = c.document as Computation
        c.jurisdiction shouldBe key
        c.currency.currencyCode shouldBe "EUR"
        c.packVersion shouldBe pack.header.version
        c.packChecksum shouldBe pack.checksum
        bg.packChecksum shouldBe pack.checksum
        c.summary.taxableBase shouldBe bg.taxableBase
        c.summary.taxDue shouldBe bg.tax.due
        c.summary.balance shouldBe bg.tax.result
        c.steps.map { it.id } shouldContainExactly bg.steps.map { it.id }
        c.steps
            .first()
            .label
            .inLanguage("bg") shouldBe
            bg.steps
                .first()
                .label.bg
        c.tree["taxableBase"] shouldBe bg.taxableBase
    }

    @Test
    fun `missing details come back as neutral missing items`() {
        val item = CaseDocumentItem("e1", "sb_45_1", "TYPED", mapOf("taxable_income" to "9000.00"))
        val input = CalculationInput(answers = Cases.answers(listOf("employed"), "E1" to "1"), items = listOf(item))
        val missing = registry.calculator(key).missing(pack, input).single()
        missing.kind shouldBe MissingKind.DETAIL
        missing.refs shouldContainExactly listOf("item:e1")
        missing.reason.inLanguage("en").isNotBlank() shouldBe true
    }

    @Test
    fun `an estimate becomes the questions of the year and the band is a provisional parameter`() {
        val calculator = registry.calculator(key)
        val case = calculator.estimate(pack, EstimateRequest(mapOf("rentGross" to BigDecimal("1000.50")), mapOf("children" to 2)))
        case.answers["R3"] shouldBe "1000.50"
        case.details["children.count"] shouldBe "2"
        val band = calculator.parameter(pack, "estimate.band_percent", null)!!
        band.provisional shouldBe true
        band.value!!.compareTo(BigDecimal.TEN) shouldBe 0
        calculator.parameter(pack, "no.such.parameter", null) shouldBe null
    }

    @Test
    fun `the form filler returns the rows of form 2001 the calculator filled`() {
        val computation = registry.calculator(key).calculate(pack, Cases.employee("20000.00", "2000.00")).computation
        val form = registry.formFiller(key).fill(pack, computation, emptyMap())
        val bg = computation.document as Computation
        form.formId shouldBe "2001"
        form.rows.map { it.code } shouldContainExactly bg.formRows.map { it.code }
        form.sections shouldBe bg.appendices
    }

    @Test
    fun `the form printer of the year is the adapter's own`() {
        registry.formPrinter(key).shouldBeInstanceOf<BgFormPrinter>()
    }

    @Test
    fun `a self-insured return is offered electronic filing only, from the stored computation or the tree`() {
        val channels = registry.filingChannels(key)
        channels.offer(pack, mapOf("partI" to mapOf("selfInsured" to true))).channels shouldContainExactly listOf("electronic")
        channels.offer(pack, mapOf("attachments" to listOf(mapOf("id" to "2004")))).restrictionReason shouldBe
            BgFilingChannels.REASON_SELF_INSURED
        channels.offer(pack, mapOf("equalisation" to listOf(mapOf("balance" to "1.00")))).channels shouldContainExactly listOf("electronic")
        val employee = channels.offer(pack, mapOf("partI" to mapOf("selfInsured" to false), "equalisation" to emptyList<Any>()))
        employee.channels shouldContainExactly listOf("electronic", "paper", "post")
        employee.restrictionReason shouldBe null
    }

    @Test
    fun `identifiers are checked by scheme and never echoed when invalid`() {
        val egn = synthetic.egn()
        val personal = registry.identifierValidators(key, IdentifierKind.PERSONAL_ID)
        personal.map { it.scheme } shouldContainExactly listOf("egn", "lnch")
        personal.first().check(egn) shouldBe IdentifierCheck.Valid(egn)
        personal.first().check("0000000001") shouldBe IdentifierCheck.Invalid(BgIdentifier.INVALID_CHECKSUM)
        val iban = synthetic.bulgarianIban()
        val typed = iban.lowercase().chunked(4).joinToString(" ")
        registry.identifierValidators(key, IdentifierKind.IBAN).single().check(typed) shouldBe IdentifierCheck.Valid(iban)
    }

    @Test
    fun `details rules report the path and a code of each bad identifier, never the value`() {
        val rules = registry.detailsRules(key)
        val details =
            mapOf(
                "egn" to synthetic.egn(),
                "iban" to "BG00XXXX00000000000000",
                "spouse" to mapOf("firstName" to "А", "lastName" to "Б", "personalId" to "123"),
                "middleName" to "",
            )
        val problems = rules.validate(pack, details)
        problems.map { it.field to it.code } shouldContainExactly
            listOf("iban" to "invalid_iban", "spouse.personalId" to "invalid_egn")
        rules.validate(pack, mapOf("firstName" to "x", "details" to mapOf("children.count" to 2))).shouldBeEmpty()
    }

    @Test
    fun `an item of the input is read as a confirmed document`() {
        val item = CaseDocumentItem("e1", "sb_45_1", "TYPED", mapOf("taxable_income" to "1000.00", "tax_total" to "100.00"))
        val input = CalculationInput(answers = Cases.answers(listOf("employed"), "E1" to "1"), items = listOf(item))
        val c =
            registry
                .calculator(key)
                .calculate(pack, input)
                .computation.document as Computation
        c.incomes
            .single()
            .taxWithheld
            .toPlainString() shouldBe "100.00"
    }
}
