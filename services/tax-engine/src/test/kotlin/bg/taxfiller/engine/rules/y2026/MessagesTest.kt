package bg.taxfiller.engine.rules.y2026

import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.nio.file.Files
import java.nio.file.Path

class MessagesTest {
    private val sourceDir: Path =
        listOf("src/main/kotlin/bg/taxfiller/engine/rules/y2026", "services/tax-engine/src/main/kotlin/bg/taxfiller/engine/rules/y2026")
            .map { Path.of(it) }
            .first { Files.isDirectory(it) }

    @Test
    fun `every issue code the calculator can raise has a text in both languages`() {
        val raise = Regex("(?:error|warning)\\(\\s*\"([a-z_]+)\"")
        val codes =
            Files.list(sourceDir).use { s -> s.filter { it.toString().endsWith(".kt") }.toList() }.flatMap { f ->
                raise.findAll(Files.readString(f)).map { it.groupValues[1] }.toList()
            }
        (codes.size > 10) shouldBe true
        codes.toSet().forEach {
            val text = Messages2026.issue(it)
            text.bg.isNotBlank() shouldBe true
            text.en.isNotBlank() shouldBe true
        }
    }

    @Test
    fun `templates are filled in`() {
        Messages2026.field("sb_45_1", "tax_withheld").en shouldBe "Value 'tax_withheld' is missing in document sb_45_1"
        Messages2026.detail("unknown.key").en shouldBe "A value is missing: unknown.key"
        Messages2026.stepRelief("children").bg shouldBe "Облекчение: children"
        Messages2026.stepIncome("RENT").en shouldBe "Rental income"
    }
}
