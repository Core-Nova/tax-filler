package bg.taxfiller.engine

import bg.taxfiller.engine.config.JurisdictionConfig
import bg.taxfiller.engine.rules.Adapters
import bg.taxfiller.engine.rules.PackPaths
import bg.taxfiller.engine.rules.RulePacks
import bg.taxfiller.jurisdiction.CountryCode
import bg.taxfiller.jurisdiction.JurisdictionConfigurationException
import bg.taxfiller.jurisdiction.JurisdictionRegistry
import bg.taxfiller.web.NotFoundException
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test

/** CY04: the engine reaches the BG adapter through the registry only (runtimeOnly, ServiceLoader). */
class JurisdictionWiringTest {
    private val packs = RulePacks()

    @Test
    fun `ENGINE_COUNTRIES lists countries, blank means every adapter found`() {
        JurisdictionConfig.parseCountries("BG, de ,") shouldBe setOf(CountryCode.of("BG"), CountryCode.of("DE"))
        JurisdictionConfig.parseCountries(" ") shouldBe null
        shouldThrow<JurisdictionConfigurationException> { JurisdictionConfig().jurisdictionRegistry("BG,XQ") }
    }

    @Test
    fun `the BG adapter is on the runtime class path and every BG pack is handed to it at start`() {
        val registry = JurisdictionConfig().jurisdictionRegistry("BG")
        registry.countries() shouldBe listOf(CountryCode.of("BG"))
        val adapters = Adapters(registry, packs)
        adapters.checkAtStart()
        adapters
            .calculator(PackPaths.of(2026))
            .pack.header.version shouldBe packs.pack(2026).version
    }

    @Test
    fun `a year or country no adapter serves is 404 year_not_supported`() {
        val none = Adapters(JurisdictionRegistry.of(emptyList()), packs)
        shouldThrow<NotFoundException> { none.calculator(PackPaths.of(2026)) }.code shouldBe "year_not_supported"
        val bg = Adapters(JurisdictionRegistry.load(countries = setOf(CountryCode.of("BG"))), packs)
        shouldThrow<NotFoundException> { bg.calculator(PackPaths.of(2019)) }.code shouldBe "year_not_supported"
    }
}
