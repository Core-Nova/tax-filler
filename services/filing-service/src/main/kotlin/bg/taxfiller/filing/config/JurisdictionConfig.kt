package bg.taxfiller.filing.config

import bg.taxfiller.contracts.taxengine.TaxEngineRestClient
import bg.taxfiller.filing.client.BundledPacks
import bg.taxfiller.filing.client.CachedJurisdictions
import bg.taxfiller.filing.client.RegistryCountryRules
import bg.taxfiller.filing.client.TaxEngineJurisdictions
import bg.taxfiller.filing.model.CountryRules
import bg.taxfiller.filing.model.JurisdictionSource
import bg.taxfiller.jurisdiction.CountryCode
import bg.taxfiller.jurisdiction.JurisdictionRegistry
import org.springframework.beans.factory.annotation.Value
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.web.client.RestClient
import java.time.Clock
import java.time.Duration

/**
 * The jurisdictions new cases may start in (CY09): tax-engine's pack registry (`GET /v1/jurisdictions`), kept per caller
 * for `taxfiller.filing.jurisdictions-ttl` (default 30 s). Replaces the old `supported-years` list.
 *
 * The country rules of a case (CY11): the country adapters (Gradle modules `jurisdictions/<cc>` on the runtime class path
 * only, found with ServiceLoader) with the bundled packs. `taxfiller.filing.countries` (`FILING_COUNTRIES`,
 * comma-separated) keeps the listed countries and fails the start when one has no adapter; empty serves every adapter found.
 */
@Configuration
class JurisdictionConfig {
    @Bean
    fun jurisdictionSource(
        filing: FilingProperties,
        clock: Clock,
        @Value("\${taxfiller.filing.jurisdictions-ttl:30s}") ttl: Duration,
    ): JurisdictionSource =
        CachedJurisdictions(
            TaxEngineJurisdictions(TaxEngineRestClient(RestClient.builder().baseUrl(filing.engineUrl).build())),
            clock,
            ttl,
        )

    @Bean
    fun jurisdictionRegistry(
        @Value("\${taxfiller.filing.countries:}") countries: String,
    ): JurisdictionRegistry = JurisdictionRegistry.load(countries = parseCountries(countries))

    /** The packs' files bundled into the jar (details schema, header, release manifest, questions' marks). */
    @Bean
    fun bundledPacks(): BundledPacks = BundledPacks()

    @Bean
    fun countryRules(
        registry: JurisdictionRegistry,
        packs: BundledPacks,
    ): CountryRules = RegistryCountryRules(registry, packs)

    /** Parses the configuration value. */
    companion object {
        /** `BG, de` → {BG, DE}; blank → null (every adapter found). */
        fun parseCountries(raw: String): Set<CountryCode>? =
            raw
                .split(',')
                .map { it.trim() }
                .filter { it.isNotEmpty() }
                .map { CountryCode.of(it) }
                .toSet()
                .ifEmpty { null }
    }
}
