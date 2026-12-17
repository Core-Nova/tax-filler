package bg.taxfiller.jurisdiction

/**
 * One country's adapter: the code of a country that cannot be data, for the tax years it supports. Implementations
 * live in the Gradle modules `jurisdictions/<cc>` (package `bg.taxfiller.jurisdictions.<cc>`), have a public no-argument
 * constructor and are listed in `META-INF/services/bg.taxfiller.jurisdiction.JurisdictionModule`, so
 * [JurisdictionRegistry.load] finds them with [java.util.ServiceLoader]. Services never name an implementation; they
 * ask the registry.
 *
 * Every method is called only with a tax year in [taxYears] (the registry guarantees it); the returned objects are
 * stateless and safe to share between threads.
 */
interface JurisdictionModule {
    /** The country this adapter serves. */
    val country: CountryCode

    /** The adapter's id as packs name it in their header (`adapter: bg@^3`), lower case. */
    val adapterId: String

    /** The adapter's own semantic version. */
    val version: AdapterVersion

    /** The tax years this adapter can compute, for example 2025..2026. */
    val taxYears: IntRange

    /** The calculator of [taxYear]. */
    fun calculator(taxYear: Int): TaxCalculator

    /** The filler of the official return of [taxYear]. */
    fun formFiller(taxYear: Int): FormFiller

    /**
     * The printer of the official return of [taxYear] (CY15: the PDF a person files on paper or keeps). An adapter that
     * cannot print yet keeps this default, and a print request for it is [JurisdictionNotSupportedException].
     */
    fun formPrinter(taxYear: Int): FormPrinter = throw JurisdictionNotSupportedException(JurisdictionKey(country, taxYear))

    /** The details checks of [taxYear]. */
    fun detailsRules(taxYear: Int): DetailsRules

    /** The identifier schemes of the country (they rarely depend on the year; a change ships as a new adapter version). */
    fun identifierValidators(): List<IdentifierValidator>

    /** The filing channel rules of [taxYear]. */
    fun filingChannels(taxYear: Int): FilingChannelRules
}
