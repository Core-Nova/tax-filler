package bg.taxfiller.jurisdictions.xt

import bg.taxfiller.jurisdiction.AdapterVersion
import bg.taxfiller.jurisdiction.CountryCode
import bg.taxfiller.jurisdiction.DetailsRules
import bg.taxfiller.jurisdiction.FilingChannelRules
import bg.taxfiller.jurisdiction.FormFiller
import bg.taxfiller.jurisdiction.FormPrinter
import bg.taxfiller.jurisdiction.IdentifierValidator
import bg.taxfiller.jurisdiction.JurisdictionModule
import bg.taxfiller.jurisdiction.TaxCalculator

/**
 * The adapter of XT, a fictional country for tests only (CY21): a flat tax on wages, a four-row return, one identifier
 * scheme and two filing channels. It exists to prove that a country is added with a pack and an adapter alone. Found by
 * `JurisdictionRegistry` through `META-INF/services`; a pack asks for it as `adapter: { id: xt, range: '^1' }`.
 */
class XtModule : JurisdictionModule {
    override val country: CountryCode = CountryCode.of("XT")
    override val adapterId: String = "xt"
    override val version: AdapterVersion = AdapterVersion(1, 0, 0)
    override val taxYears: IntRange = YEAR..YEAR

    private val calculator = XtCalculator()
    private val formFiller = XtFormFiller()
    private val formPrinter = XtFormPrinter()
    private val detailsRules = XtDetailsRules()
    private val channels = XtFilingChannels()

    override fun calculator(taxYear: Int): TaxCalculator = calculator

    override fun formFiller(taxYear: Int): FormFiller = formFiller

    override fun formPrinter(taxYear: Int): FormPrinter = formPrinter

    override fun detailsRules(taxYear: Int): DetailsRules = detailsRules

    override fun identifierValidators(): List<IdentifierValidator> = listOf(XtIdentifier)

    override fun filingChannels(taxYear: Int): FilingChannelRules = channels

    private companion object {
        const val YEAR = 2026
    }
}
