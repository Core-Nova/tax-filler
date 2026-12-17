package bg.taxfiller.jurisdictions.bg.y2026

import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.nio.file.Files
import java.nio.file.Path

class MessagesTest {
    private val sourceDir: Path =
        listOf(
            "src/main/kotlin/bg/taxfiller/jurisdictions/bg/y2026",
            "jurisdictions/bg/src/main/kotlin/bg/taxfiller/jurisdictions/bg/y2026",
        ).map { Path.of(it) }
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
            val text = Cases.messages.issue(it)
            text.bg.isNotBlank() shouldBe true
            text.en.isNotBlank() shouldBe true
        }
    }

    @Test
    fun `templates are filled in`() {
        Cases.messages.field("sb_45_1", "tax_withheld").en shouldBe "Value 'tax_withheld' is missing in document sb_45_1"
        Cases.messages.detail("unknown.key").en shouldBe "A value is missing: unknown.key"
        Cases.messages.stepRelief("children").bg shouldBe "Облекчение: children"
        Cases.messages.stepIncome("RENT").en shouldBe "Rental income"
    }
}
