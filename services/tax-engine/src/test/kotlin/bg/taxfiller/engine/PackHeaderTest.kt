package bg.taxfiller.engine

import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import org.junit.jupiter.api.Test
import java.time.LocalDate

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

    private fun reason(yaml: String): String = shouldThrow<IllegalArgumentException> { PackHeader.parse(yaml) }.message ?: ""

    @Test
    fun `the shipped BG 2026 header is read and agrees with its questions`() {
        val key = PackKey("BG", 2026)
        val header = PackHeader.load(key)
        header.country shouldBe "BG"
        header.year shouldBe 2026
        header.currency shouldBe "EUR"
        header.languages shouldContainExactly listOf("bg", "en")
        header.deadlineDate shouldBe LocalDate.of(2027, 4, 30)
        header.adapter.toString() shouldBe "bg@^1"
        header.extends shouldBe null
        header.requireMatches(key, RulePack.load(key))
    }

    @Test
    fun `a header that does not fit its folder or its questions is refused`() {
        val pack = RulePack.load(PackKey.of(2026))
        val header = PackHeader.parse(good).copy(version = pack.version)
        shouldThrow<IllegalArgumentException> { header.requireMatches(PackKey("DE", 2026), pack) }
            .message shouldContain "says BG/2026"
        shouldThrow<IllegalArgumentException> { header.copy(version = "2026.9.9").requireMatches(PackKey.of(2026), pack) }
            .message shouldContain "questions.yaml ${pack.version}"
        shouldThrow<IllegalArgumentException> { header.copy(currency = "BGN").requireMatches(PackKey.of(2026), pack) }
            .message shouldContain "currency BGN"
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
        PackHeader.parse(with("extends:", "extends: BG/2025")).extends shouldBe "BG/2025"
        reason(with("extends:", "extends: 2025")) shouldContain "<country>/<year>"
        reason(with("extends:", "extends: DE/2025")) shouldContain "own country"
        reason(with("extends:", "extends: BG/2026")) shouldContain "earlier year"
    }

    @Test
    fun `a pack key is an upper-case country and a year, and finds its folder in a resource url`() {
        PackKey("BG", 2026).file("questions.yaml") shouldBe "/rulepacks/BG/2026/questions.yaml"
        PackKey.of(2026) shouldBe PackKey("BG", 2026)
        PackKey.fromUrl("jar:file:/app.jar!/BOOT-INF/classes!/rulepacks/BG/2026/questions.yaml") shouldBe PackKey("BG", 2026)
        PackKey.fromUrl("file:/x/rulepacks/2026/questions.yaml") shouldBe null
        shouldThrow<IllegalArgumentException> { PackKey("bg", 2026) }
        shouldThrow<IllegalArgumentException> { PackKey("BGR", 2026) }
    }
}
