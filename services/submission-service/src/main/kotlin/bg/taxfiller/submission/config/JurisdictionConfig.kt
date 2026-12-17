package bg.taxfiller.submission.config

import bg.taxfiller.jurisdiction.CountryCode
import bg.taxfiller.jurisdiction.JurisdictionRegistry
import bg.taxfiller.submission.client.BundledPackSource
import bg.taxfiller.submission.client.ChannelOfferSource
import bg.taxfiller.submission.client.PackSource
import bg.taxfiller.submission.client.RegistryChannelOfferSource
import bg.taxfiller.submission.render.FormPdfRenderer
import bg.taxfiller.submission.render.JurisdictionFormRenderer
import org.springframework.beans.factory.annotation.Value
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

/**
 * The country adapters this service prints with (CY15) and asks for a return's filing channels (CY16), like tax-engine's
 * JurisdictionConfig: Gradle modules `jurisdictions/<cc>` on the runtime class path only, found with ServiceLoader.
 * `taxfiller.submission.countries` (`SUBMISSION_COUNTRIES`, comma-separated) keeps the listed countries and fails the start when one has no adapter; empty
 * serves every adapter found. `taxfiller.submission.default-country` is the country of every preparation until
 * preparations record their own.
 */
@Configuration
class JurisdictionConfig {
    @Bean
    fun jurisdictionRegistry(
        @Value("\${taxfiller.submission.countries:}") countries: String,
    ): JurisdictionRegistry = JurisdictionRegistry.load(countries = parseCountries(countries))

    @Bean
    fun packSource(): PackSource = BundledPackSource()

    @Bean
    fun formPdfRenderer(
        registry: JurisdictionRegistry,
        packs: PackSource,
        @Value("\${taxfiller.submission.default-country:BG}") country: String,
    ): FormPdfRenderer = JurisdictionFormRenderer(registry, packs, CountryCode.of(country))

    @Bean
    fun channelOfferSource(
        registry: JurisdictionRegistry,
        packs: PackSource,
        @Value("\${taxfiller.submission.default-country:BG}") country: String,
    ): ChannelOfferSource = RegistryChannelOfferSource(registry, packs, CountryCode.of(country))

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
