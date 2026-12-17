package bg.taxfiller.jurisdiction.fixture

import bg.taxfiller.jurisdiction.AdapterVersion
import bg.taxfiller.jurisdiction.CalculationInput
import bg.taxfiller.jurisdiction.CalculationResult
import bg.taxfiller.jurisdiction.ChannelOffer
import bg.taxfiller.jurisdiction.Computation
import bg.taxfiller.jurisdiction.CountryCode
import bg.taxfiller.jurisdiction.DetailsRules
import bg.taxfiller.jurisdiction.EstimateRequest
import bg.taxfiller.jurisdiction.FieldProblem
import bg.taxfiller.jurisdiction.FilingChannelRules
import bg.taxfiller.jurisdiction.FilledForm
import bg.taxfiller.jurisdiction.FormFiller
import bg.taxfiller.jurisdiction.FormPrinter
import bg.taxfiller.jurisdiction.IdentifierCheck
import bg.taxfiller.jurisdiction.IdentifierKind
import bg.taxfiller.jurisdiction.IdentifierValidator
import bg.taxfiller.jurisdiction.JurisdictionModule
import bg.taxfiller.jurisdiction.JurisdictionPack
import bg.taxfiller.jurisdiction.MissingItem
import bg.taxfiller.jurisdiction.PackParameter
import bg.taxfiller.jurisdiction.PrintRequest
import bg.taxfiller.jurisdiction.PrintedForm
import bg.taxfiller.jurisdiction.TaxCalculator
import java.time.LocalDate

/** A calculator that computes nothing; the registry tests only need an object to hand out. */
object NoCalculator : TaxCalculator {
    override fun calculate(
        pack: JurisdictionPack,
        input: CalculationInput,
    ): CalculationResult = throw UnsupportedOperationException("stub")

    override fun estimate(
        pack: JurisdictionPack,
        request: EstimateRequest,
    ): CalculationInput = CalculationInput()

    override fun missing(
        pack: JurisdictionPack,
        input: CalculationInput,
    ): List<MissingItem> = emptyList()

    override fun parameter(
        pack: JurisdictionPack,
        key: String,
        on: LocalDate?,
    ): PackParameter? = null
}

/** A form filler of an empty form. */
object EmptyFormFiller : FormFiller {
    override fun fill(
        pack: JurisdictionPack,
        computation: Computation,
        details: Map<String, Any?>,
    ): FilledForm = FilledForm("empty", emptyList(), emptyList(), emptyList(), emptyList())
}

/** A printer that writes the document id as the whole "PDF"; the registry tests only need an object to hand out. */
object IdPrinter : FormPrinter {
    override fun detailSources(snapshot: Map<String, Any?>): Set<String> = emptySet()

    override fun print(
        pack: JurisdictionPack,
        request: PrintRequest,
    ): PrintedForm = PrintedForm(request.documentId.toByteArray(), "${request.documentId}.pdf")
}

/** Details rules that accept everything. */
object NoDetailsRules : DetailsRules {
    override fun validate(
        pack: JurisdictionPack,
        details: Map<String, Any?>,
    ): List<FieldProblem> = emptyList()
}

/** One filing channel, always. */
object PaperOnly : FilingChannelRules {
    override fun offer(
        pack: JurisdictionPack,
        computation: Map<String, Any?>,
    ): ChannelOffer = ChannelOffer(listOf("paper"), null)
}

/** A fictional personal number: exactly 4 digits. */
object FourDigits : IdentifierValidator {
    override val kind = IdentifierKind.PERSONAL_ID
    override val scheme = "four"

    override fun check(raw: String): IdentifierCheck {
        val value = raw.replace(" ", "")
        val wellFormed = value.length == LENGTH && value.all { it.isDigit() }
        return if (wellFormed) IdentifierCheck.Valid(value) else IdentifierCheck.Invalid("invalid_format")
    }

    private const val LENGTH = 4
}

/** A configurable adapter whose parts are the stubs above. */
open class StubModule(
    country: String,
    override val adapterId: String,
    version: String,
    override val taxYears: IntRange,
) : JurisdictionModule {
    override val country: CountryCode = CountryCode.of(country)
    override val version: AdapterVersion = AdapterVersion.parse(version)

    override fun calculator(taxYear: Int): TaxCalculator = NoCalculator

    override fun formFiller(taxYear: Int): FormFiller = EmptyFormFiller

    override fun detailsRules(taxYear: Int): DetailsRules = NoDetailsRules

    override fun identifierValidators(): List<IdentifierValidator> = listOf(FourDigits)

    override fun filingChannels(taxYear: Int): FilingChannelRules = PaperOnly
}

/** The fictional test country XT, discovered through `META-INF/services` of the test resources. */
class XtModule : StubModule("XT", "xt", "1.2.0", 2025..2026)

/** A second fictional country, XU, also discovered; unlike XT it can print its return. */
class XuModule : StubModule("XU", "xu", "0.1.0", 2026..2026) {
    override fun formPrinter(taxYear: Int): FormPrinter = IdPrinter
}

/** An XT adapter overlapping [XtModule] in 2026; listed only by the tests that need a conflict. */
class XtRivalModule : StubModule("XT", "xt-rival", "1.0.0", 2026..2027)
