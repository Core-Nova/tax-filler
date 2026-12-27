package bg.taxfiller.jurisdiction

import java.util.ServiceConfigurationError
import java.util.ServiceLoader

/**
 * The adapters a process serves, keyed by country and tax year. Built once at start ([load] discovers the
 * [JurisdictionModule] implementations on the class path with [ServiceLoader]; [of] takes a fixed list) and immutable
 * afterwards, so it is safe to share between threads without locking.
 *
 * Building refuses, with a [JurisdictionConfigurationException]:
 * - two adapters of one country whose tax years overlap (one adapter per country and year);
 * - one adapter id used for two countries;
 * - an adapter with an empty year range or a malformed id.
 *
 * Looking up a country or year nobody serves throws [JurisdictionNotSupportedException] (`jurisdiction_not_supported`).
 * Whether a pack is open is not this registry's question: the pack registry in tax-engine answers it
 * (`jurisdiction_not_open`).
 */
class JurisdictionRegistry private constructor(
    adapters: List<JurisdictionModule>,
) {
    private val byCountry: Map<CountryCode, List<JurisdictionModule>> =
        adapters.groupBy { it.country }.mapValues { (_, list) -> list.sortedBy { it.taxYears.first } }

    /** Every adapter, ordered by country and first tax year. */
    val modules: List<JurisdictionModule> = byCountry.keys.sortedBy { it.value }.flatMap { byCountry.getValue(it) }

    init {
        adapters.forEach(::checkModule)
        byCountry.forEach { (country, list) -> checkNoOverlap(country, list) }
        checkAdapterIdsPerCountry(adapters)
    }

    /** The countries served, in alphabetical order. */
    fun countries(): List<CountryCode> = byCountry.keys.sortedBy { it.value }

    /** True when an adapter serves [key]. */
    fun supports(key: JurisdictionKey): Boolean = find(key) != null

    /** The adapter serving [key], or null. */
    fun find(key: JurisdictionKey): JurisdictionModule? = byCountry[key.country]?.firstOrNull { key.taxYear in it.taxYears }

    /** The adapter serving [key]; throws [JurisdictionNotSupportedException] when none does. */
    fun module(key: JurisdictionKey): JurisdictionModule = find(key) ?: throw JurisdictionNotSupportedException(key)

    /**
     * The adapter serving the pack described by [header]: the adapter of its jurisdiction, which must also satisfy the
     * pack's adapter requirement. An unserved jurisdiction is [JurisdictionNotSupportedException]; an adapter that does
     * not satisfy the requirement is a [JurisdictionConfigurationException] (the pack was published for another adapter).
     */
    fun moduleFor(header: PackHeader): JurisdictionModule {
        val module = module(header.key)
        if (!header.adapter.isSatisfiedBy(module.adapterId, module.version)) {
            throw JurisdictionConfigurationException(
                "pack ${header.key}@${header.version} needs adapter ${header.adapter}, " +
                    "found ${module.adapterId}@${module.version}",
            )
        }
        return module
    }

    /** The calculator of [key]. */
    fun calculator(key: JurisdictionKey): TaxCalculator = module(key).calculator(key.taxYear)

    /** The form filler of [key]. */
    fun formFiller(key: JurisdictionKey): FormFiller = module(key).formFiller(key.taxYear)

    /** The form printer of [key]; [JurisdictionNotSupportedException] also when its adapter cannot print. */
    fun formPrinter(key: JurisdictionKey): FormPrinter = module(key).formPrinter(key.taxYear)

    /** The details rules of [key]. */
    fun detailsRules(key: JurisdictionKey): DetailsRules = module(key).detailsRules(key.taxYear)

    /** The filing channel rules of [key]. */
    fun filingChannels(key: JurisdictionKey): FilingChannelRules = module(key).filingChannels(key.taxYear)

    /** The identifier schemes of [key]'s adapter for the field type [kind] (a country may have several); empty when none. */
    fun identifierValidators(
        key: JurisdictionKey,
        kind: IdentifierKind,
    ): List<IdentifierValidator> = module(key).identifierValidators().filter { it.kind == kind }

    /**
     * The identifier schemes of [country] for [kind], from its newest adapter: what a valid number looks like does not
     * depend on the tax year, so a month of a year whose return no adapter computes yet can still check numbers (TX26).
     * Empty when no adapter serves the country.
     */
    fun identifierValidators(
        country: CountryCode,
        kind: IdentifierKind,
    ): List<IdentifierValidator> =
        byCountry[country]
            ?.last()
            ?.identifierValidators()
            .orEmpty()
            .filter { it.kind == kind }

    /** Builds registries. */
    companion object {
        private val ADAPTER_ID = Regex("[a-z][a-z0-9_-]*")

        /**
         * Discovers every [JurisdictionModule] listed in `META-INF/services` of [classLoader]. When [countries] is given
         * (`ENGINE_COUNTRIES=BG`), only the adapters of those countries are kept, and each of them must be present.
         */
        fun load(
            classLoader: ClassLoader = defaultClassLoader(),
            countries: Set<CountryCode>? = null,
        ): JurisdictionRegistry {
            val found = discover(classLoader)
            if (countries == null) return JurisdictionRegistry(found)
            val missing = countries - found.map { it.country }.toSet()
            if (missing.isNotEmpty()) {
                throw JurisdictionConfigurationException("no adapter on the class path for ${missing.sortedBy { it.value }}")
            }
            return JurisdictionRegistry(found.filter { it.country in countries })
        }

        /** A registry of exactly [modules] (tests, or wiring without discovery). */
        fun of(modules: List<JurisdictionModule>): JurisdictionRegistry = JurisdictionRegistry(modules.toList())

        private fun defaultClassLoader(): ClassLoader =
            Thread.currentThread().contextClassLoader ?: JurisdictionRegistry::class.java.classLoader

        private fun discover(classLoader: ClassLoader): List<JurisdictionModule> =
            try {
                ServiceLoader.load(JurisdictionModule::class.java, classLoader).toList()
            } catch (e: ServiceConfigurationError) {
                throw JurisdictionConfigurationException("cannot load a jurisdiction adapter: ${e.message}").also { it.initCause(e) }
            }

        private fun checkModule(module: JurisdictionModule) {
            val name = module.javaClass.name
            if (!ADAPTER_ID.matches(module.adapterId)) {
                throw JurisdictionConfigurationException("$name: adapter id must be lower case letters, digits, - or _")
            }
            if (module.taxYears.isEmpty()) {
                throw JurisdictionConfigurationException("$name: supports no tax year")
            }
        }

        private fun checkNoOverlap(
            country: CountryCode,
            modules: List<JurisdictionModule>,
        ) {
            modules.zipWithNext().forEach { (earlier, later) ->
                if (later.taxYears.first <= earlier.taxYears.last) {
                    throw JurisdictionConfigurationException(
                        "two adapters for $country in overlapping tax years: ${describe(earlier)} and ${describe(later)}",
                    )
                }
            }
        }

        private fun checkAdapterIdsPerCountry(modules: List<JurisdictionModule>) {
            modules.groupBy { it.adapterId }.forEach { (id, list) ->
                val countries = list.map { it.country }.distinct()
                if (countries.size > 1) {
                    throw JurisdictionConfigurationException("adapter id $id is used for several countries: $countries")
                }
            }
        }

        private fun describe(module: JurisdictionModule): String =
            "${module.javaClass.name} (${module.adapterId}@${module.version}, ${module.taxYears})"
    }
}
