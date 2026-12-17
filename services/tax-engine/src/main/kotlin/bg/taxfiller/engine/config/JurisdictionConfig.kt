package bg.taxfiller.engine.config

import bg.taxfiller.jurisdiction.CountryCode
import bg.taxfiller.jurisdiction.JurisdictionRegistry
import org.springframework.beans.factory.annotation.Value
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

/**
 * The country adapters this engine serves (CY04, replaces CalculatorConfig). Adapters are Gradle modules
 * `jurisdictions/<cc>` on the runtime class path only, found with ServiceLoader; `taxfiller.engine.countries`
 * (`ENGINE_COUNTRIES`, comma-separated, for example `BG`) keeps the listed countries and fails the start when one has no
 * adapter; empty serves every adapter found. A new tax year or country adds a pack and an adapter, never a bean here.
 */
@Configuration
class JurisdictionConfig {
    @Bean
    fun jurisdictionRegistry(
        @Value("\${taxfiller.engine.countries:}") countries: String,
    ): JurisdictionRegistry = JurisdictionRegistry.load(countries = parseCountries(countries))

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
