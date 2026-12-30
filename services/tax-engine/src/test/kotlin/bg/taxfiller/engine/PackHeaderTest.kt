package bg.taxfiller.engine

import bg.taxfiller.engine.rules.PackHeaders
import bg.taxfiller.engine.rules.PackPaths
import bg.taxfiller.engine.rules.RulePack
import bg.taxfiller.engine.rules.file
import bg.taxfiller.jurisdiction.JurisdictionKey
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import org.junit.jupiter.api.Test
import java.time.LocalDate
import java.util.Currency

class PackHeaderTest {
    private val good =
        """
        country: BG
        year: 2026
        version: '2026.0.15'
        currency: EUR
        languages: [bg, en]
        deadline: '2027-04-30'
        adapter: { id: bg, range: '^1' }
        extends: null
        """.trimIndent()

    private fun with(
        line: String,
        replacement: String,
    ): String = good.lines().joinToString("\n") { if (it.startsWith(line)) replacement else it }

    private fun reason(yaml: String): String = shouldThrow<IllegalArgumentException> { PackHeaders.parse(yaml) }.message ?: ""

    @Test
    fun `the shipped BG 2026 header is read and agrees with its questions`() {
        val key = JurisdictionKey.of("BG", 2026)
        val header = PackHeaders.load(key)
        header.key shouldBe key
        header.currency.currencyCode shouldBe "EUR"
        header.languages shouldContainExactly listOf("bg", "en")
        header.filingDeadline shouldBe LocalDate.of(2027, 4, 30)
        header.adapter.toString() shouldBe "bg@^1.1.0"
        PackHeaders.requireMatches(header, key, RulePack.load(key))
    }

    @Test
    fun `a header that does not fit its folder or its questions is refused`() {
        val pack = RulePack.load(PackPaths.of(2026))
        val header = PackHeaders.parse(good).copy(version = pack.version)
        shouldThrow<IllegalArgumentException> { PackHeaders.requireMatches(header, JurisdictionKey.of("DE", 2026), pack) }
            .message shouldContain "says BG/2026"
        shouldThrow<IllegalArgumentException> { PackHeaders.requireMatches(header.copy(version = "2026.9.9"), PackPaths.of(2026), pack) }
            .message shouldContain "questions.yaml ${pack.version}"
        shouldThrow<IllegalArgumentException> {
            PackHeaders.requireMatches(header.copy(currency = Currency.getInstance("BGN")), PackPaths.of(2026), pack)
        }.message shouldContain "currency BGN"
    }

    @Test
    fun `each field is checked when read`() {
        reason(with("country:", "country: bg")) shouldContain "alpha-2"
        reason(with("currency:", "currency: euro")) shouldContain "ISO 4217"
        reason(with("languages:", "languages: []")) shouldContain "at least one"
        reason(with("languages:", "languages: [bg, bg]")) shouldContain "twice"
        reason(with("version:", "version: '2025.0.1'")) shouldContain "does not start with the year"
        reason(with("deadline:", "deadline: '30.04.2027'")) shouldContain "ISO date"
        reason(with("deadline:", "deadline: '2026-04-30'")) shouldContain "not after the tax year"
        reason(with("adapter:", "adapter: { id: BG, range: '^1' }")) shouldContain "adapter id"
        reason(with("adapter:", "adapter: { id: bg, range: 'latest' }")) shouldContain "adapter range"
    }

    @Test
    fun `extends names an earlier pack of the same country`() {
        // checked when read; the runtime header does not carry it (CY08 flattens packs at build time)
        PackHeaders.parse(with("extends:", "extends: BG/2025")).key shouldBe JurisdictionKey.of("BG", 2026)
        reason(with("extends:", "extends: 2025")) shouldContain "<country>/<year>"
        reason(with("extends:", "extends: DE/2025")) shouldContain "own country"
        reason(with("extends:", "extends: BG/2026")) shouldContain "earlier year"
    }

    @Test
    fun `a pack key is an upper-case country and a year, and finds its folder in a resource url`() {
        JurisdictionKey.of("BG", 2026).file("questions.yaml") shouldBe "/rulepacks/BG/2026/questions.yaml"
        PackPaths.of(2026) shouldBe JurisdictionKey.of("BG", 2026)
        PackPaths.fromUrl("jar:file:/app.jar!/BOOT-INF/classes!/rulepacks/BG/2026/questions.yaml") shouldBe JurisdictionKey.of("BG", 2026)
        PackPaths.fromUrl("file:/x/rulepacks/2026/questions.yaml") shouldBe null
        shouldThrow<IllegalArgumentException> { JurisdictionKey.of("BGR", 2026) }
    }
}
