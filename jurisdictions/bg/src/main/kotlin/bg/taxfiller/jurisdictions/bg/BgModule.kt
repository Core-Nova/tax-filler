package bg.taxfiller.jurisdictions.bg

import bg.taxfiller.jurisdiction.AdapterVersion
import bg.taxfiller.jurisdiction.CountryCode
import bg.taxfiller.jurisdiction.DetailsRules
import bg.taxfiller.jurisdiction.FilingChannelRules
import bg.taxfiller.jurisdiction.FormFiller
import bg.taxfiller.jurisdiction.FormPrinter
import bg.taxfiller.jurisdiction.IdentifierValidator
import bg.taxfiller.jurisdiction.JurisdictionModule
import bg.taxfiller.jurisdiction.TaxCalculator
import bg.taxfiller.jurisdictions.bg.y2025.Bg2025Calculator
import bg.taxfiller.jurisdictions.bg.y2026.Bg2026Calculator

/**
 * The Bulgarian adapter (CY04): the code of Bulgarian law that cannot be data, for the tax years whose packs exist
 * (`rulepacks/BG/<year>`: 2025 and 2026). Found by `JurisdictionRegistry` through
 * `META-INF/services/bg.taxfiller.jurisdiction.JurisdictionModule`; services never name this class. A pack asks for it as
 * `adapter: { id: bg, range: '^1.2' }` (1.1.0 needs the parameters of the legal review of December 2026, such as
 * `selfinsured.codes.no_final`, and 1.2.0 `selfinsured.employment_minimum`, so an older pack is not computed with it). A new
 * year adds a calculator package and widens [taxYears]; 2025 (CY20) runs the 2026 steps on its own pack ([Bg2025Calculator]).
 */
class BgModule : JurisdictionModule {
    override val country: CountryCode = CountryCode.of("BG")
    override val adapterId: String = "bg"
    override val version: AdapterVersion = AdapterVersion(1, 2, 0)
    override val taxYears: IntRange = FIRST_YEAR..LAST_YEAR

    private val calculator2025 = Bg2025Calculator()
    private val calculator2026 = Bg2026Calculator()
    private val formFiller = BgFormFiller()
    private val formPrinter = BgFormPrinter()
    private val detailsRules = BgDetailsRules()
    private val channels = BgFilingChannels()

    override fun calculator(taxYear: Int): TaxCalculator = if (taxYear == YEAR_2025) calculator2025 else calculator2026

    override fun formFiller(taxYear: Int): FormFiller = formFiller

    override fun formPrinter(taxYear: Int): FormPrinter = formPrinter

    override fun detailsRules(taxYear: Int): DetailsRules = detailsRules

    override fun identifierValidators(): List<IdentifierValidator> = BgIdentifier.all()

    override fun filingChannels(taxYear: Int): FilingChannelRules = channels

    private companion object {
        const val FIRST_YEAR = 2025
        const val YEAR_2025 = 2025
        const val LAST_YEAR = 2026
    }
}
