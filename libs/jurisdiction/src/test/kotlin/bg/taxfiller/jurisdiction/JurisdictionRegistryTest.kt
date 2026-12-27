package bg.taxfiller.jurisdiction

import bg.taxfiller.jurisdiction.fixture.FourDigits
import bg.taxfiller.jurisdiction.fixture.IdPrinter
import bg.taxfiller.jurisdiction.fixture.NoCalculator
import bg.taxfiller.jurisdiction.fixture.PaperOnly
import bg.taxfiller.jurisdiction.fixture.StubModule
import bg.taxfiller.jurisdiction.fixture.XtModule
import bg.taxfiller.jurisdiction.fixture.XtRivalModule
import bg.taxfiller.jurisdiction.fixture.XuModule
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import io.kotest.matchers.types.shouldBeInstanceOf
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import java.net.URLClassLoader
import java.nio.file.Files
import java.nio.file.Path
import java.util.Currency
import java.util.concurrent.Callable
import java.util.concurrent.Executors

class JurisdictionRegistryTest {
    private val xt2026 = JurisdictionKey.of("XT", 2026)

    @Test
    fun `discovers the adapters listed in META-INF services`() {
        val registry = JurisdictionRegistry.load()

        registry.countries().map { it.value } shouldContainExactly listOf("XT", "XU")
        registry.module(xt2026).shouldBeInstanceOf<XtModule>()
        registry.module(JurisdictionKey.of("XT", 2025)).shouldBeInstanceOf<XtModule>()
        registry.module(JurisdictionKey.of("XU", 2026)).shouldBeInstanceOf<XuModule>()
    }

    @Test
    fun `hands out the parts of the adapter for a jurisdiction`() {
        val registry = JurisdictionRegistry.load()

        registry.calculator(xt2026) shouldBe NoCalculator
        registry.filingChannels(xt2026) shouldBe PaperOnly
        registry.identifierValidators(xt2026, IdentifierKind.PERSONAL_ID) shouldContainExactly listOf(FourDigits)
        registry.identifierValidators(xt2026, IdentifierKind.COMPANY_ID).shouldBeEmpty()
    }

    @Test
    fun `hands out the form printer of an adapter that has one, and refuses one that cannot print`() {
        val registry = JurisdictionRegistry.load()

        registry.formPrinter(JurisdictionKey.of("XU", 2026)) shouldBe IdPrinter
        shouldThrow<JurisdictionNotSupportedException> { registry.formPrinter(xt2026) }.key shouldBe xt2026
        shouldThrow<JurisdictionNotSupportedException> { registry.formPrinter(JurisdictionKey.of("XU", 2030)) }
    }

    @Test
    fun `keeps only the configured countries and requires each of them`() {
        val onlyXt = JurisdictionRegistry.load(countries = setOf(CountryCode.of("XT")))
        onlyXt.countries().map { it.value } shouldContainExactly listOf("XT")

        val error =
            shouldThrow<JurisdictionConfigurationException> {
                JurisdictionRegistry.load(countries = setOf(CountryCode.of("XT"), CountryCode.of("ZZ")))
            }
        error.message shouldContain "ZZ"
    }

    @Test
    fun `an unknown country is jurisdiction_not_supported`() {
        val registry = JurisdictionRegistry.load()
        val key = JurisdictionKey.of("DE", 2026)

        val error = shouldThrow<JurisdictionNotSupportedException> { registry.module(key) }

        error.code shouldBe "jurisdiction_not_supported"
        error.message shouldBe JurisdictionErrorCodes.NOT_SUPPORTED
        error.key shouldBe key
        registry.find(key) shouldBe null
        registry.supports(key) shouldBe false
    }

    @Test
    fun `a known country outside its adapter's years is jurisdiction_not_supported`() {
        val registry = JurisdictionRegistry.load()

        shouldThrow<JurisdictionNotSupportedException> { registry.calculator(JurisdictionKey.of("XT", 2024)) }
        shouldThrow<JurisdictionNotSupportedException> { registry.module(JurisdictionKey.of("XU", 2027)) }
    }

    @Test
    fun `the identifier schemes of a country do not depend on the year`() {
        val registry = JurisdictionRegistry.load()
        val xt = CountryCode.of("XT")

        IdentifierKind.entries.forEach { kind ->
            registry.identifierValidators(xt, kind) shouldBe registry.identifierValidators(JurisdictionKey.of("XT", 2026), kind)
            registry.identifierValidators(CountryCode.of("DE"), kind) shouldBe emptyList()
        }
    }

    @Test
    fun `a pack is complete unless its header says it has only the rules of a month`() {
        PackScope.of(null) shouldBe PackScope.FULL
        PackScope.of("monthly") shouldBe PackScope.MONTHLY
        shouldThrow<IllegalArgumentException> { PackScope.of("half") }.message shouldContain "full or monthly"
    }

    @Test
    fun `two adapters for one country and year are refused`() {
        val error =
            shouldThrow<JurisdictionConfigurationException> {
                JurisdictionRegistry.of(listOf(XtModule(), XtRivalModule()))
            }
        error.message shouldContain "overlapping"
    }

    @Test
    fun `one adapter listed twice is refused`() {
        shouldThrow<JurisdictionConfigurationException> { JurisdictionRegistry.of(listOf(XtModule(), XtModule())) }
    }

    @Test
    fun `adapters of one country with separate years are kept apart`() {
        val older = StubModule("XT", "xt-old", "1.0.0", 2020..2024)
        val registry = JurisdictionRegistry.of(listOf(XtModule(), older))

        registry.module(JurisdictionKey.of("XT", 2023)) shouldBe older
        registry.module(xt2026).shouldBeInstanceOf<XtModule>()
        registry.modules.map { it.adapterId } shouldContainExactly listOf("xt-old", "xt")
    }

    @Test
    fun `one adapter id for two countries is refused`() {
        shouldThrow<JurisdictionConfigurationException> {
            JurisdictionRegistry.of(listOf(XtModule(), StubModule("XV", "xt", "1.0.0", 2030..2030)))
        }
    }

    @Test
    fun `an adapter without years or with a malformed id is refused`() {
        shouldThrow<JurisdictionConfigurationException> {
            JurisdictionRegistry.of(listOf(StubModule("XT", "xt", "1.0.0", IntRange.EMPTY)))
        }
        shouldThrow<JurisdictionConfigurationException> {
            JurisdictionRegistry.of(listOf(StubModule("XT", "Xt Adapter", "1.0.0", 2026..2026)))
        }
    }

    @Test
    fun `a conflicting adapter found on the class path stops the load`(
        @TempDir dir: Path,
    ) {
        val loader = loaderListing(dir, XtRivalModule::class.java.name)

        val error = shouldThrow<JurisdictionConfigurationException> { JurisdictionRegistry.load(loader) }
        error.message shouldContain "overlapping"
    }

    @Test
    fun `a services entry naming a missing class stops the load`(
        @TempDir dir: Path,
    ) {
        val loader = loaderListing(dir, "bg.taxfiller.jurisdiction.fixture.NoSuchModule")

        val error = shouldThrow<JurisdictionConfigurationException> { JurisdictionRegistry.load(loader) }
        error.message shouldContain "cannot load a jurisdiction adapter"
    }

    @Test
    fun `a failed adapter load keeps the loader error as the cause`(
        @TempDir dir: Path,
    ) {
        val loader = loaderListing(dir, "bg.taxfiller.jurisdiction.fixture.NoSuchModule")

        val error = shouldThrow<JurisdictionConfigurationException> { JurisdictionRegistry.load(loader) }
        error.cause.shouldBeInstanceOf<java.util.ServiceConfigurationError>()
    }

    @Test
    fun `the adapter must satisfy the pack's adapter requirement`() {
        val registry = JurisdictionRegistry.load()

        registry.moduleFor(header("xt@^1")).shouldBeInstanceOf<XtModule>()
        registry.moduleFor(header("xt@1.2.0")).shouldBeInstanceOf<XtModule>()
        shouldThrow<JurisdictionConfigurationException> { registry.moduleFor(header("xt@^2")) }
        shouldThrow<JurisdictionConfigurationException> { registry.moduleFor(header("xt@^1.3")) }
        shouldThrow<JurisdictionConfigurationException> { registry.moduleFor(header("other@^1")) }
    }

    @Test
    fun `lookups are safe from many threads at once`() {
        val registry = JurisdictionRegistry.load()
        val pool = Executors.newFixedThreadPool(THREADS)
        try {
            val tasks = (1..LOOKUPS).map { Callable { registry.module(xt2026).adapterId } }
            pool.invokeAll(tasks).map { it.get() }.distinct() shouldContainExactly listOf("xt")
        } finally {
            pool.shutdown()
        }
    }

    private fun header(adapter: String) =
        PackHeader(
            key = xt2026,
            version = "2026.0.1",
            currency = Currency.getInstance("EUR"),
            languages = listOf("en"),
            filingDeadline = null,
            adapter = AdapterRequirement.parse(adapter),
        )

    /** A class loader that sees the test classes plus one extra services entry naming [className]. */
    private fun loaderListing(
        dir: Path,
        className: String,
    ): ClassLoader {
        val services = dir.resolve("META-INF/services")
        Files.createDirectories(services)
        Files.writeString(services.resolve(JurisdictionModule::class.java.name), className + "\n")
        return URLClassLoader(arrayOf(dir.toUri().toURL()), javaClass.classLoader)
    }

    private companion object {
        const val THREADS = 8
        const val LOOKUPS = 200
    }
}
