package bg.taxfiller.jurisdictions.bg.y2026

import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.nio.file.Files
import java.nio.file.Path

/**
 * Every number lives in parameters.yaml: a calculator source file may contain only the literals
 * 0, 1 and 100 (and numeric text that is not a number, like regex or keys). The scan reads the real source files.
 */
class NoNumbersInCalculatorTest {
    private val sourceDir: Path =
        listOf(
            "src/main/kotlin/bg/taxfiller/jurisdictions/bg/y2026",
            "jurisdictions/bg/src/main/kotlin/bg/taxfiller/jurisdictions/bg/y2026",
        ).map { Path.of(it) }
            .first { Files.isDirectory(it) }

    private val allowed = setOf("0", "1", "100")
    private val number = Regex("(?<![\\w.])\\d+(\\.\\d+)?(?![\\w.])")
    private val wholeNumberString = Regex("\"\\s*-?\\d+(\\.\\d+)?\\s*\"")

    private fun withoutCommentsAndText(source: String): String =
        source
            .replace(Regex("/\\*[\\s\\S]*?\\*/"), " ")
            .lines()
            .joinToString("\n") { it.replace(Regex("//.*$"), "") }

    private fun literalsIn(source: String): List<String> {
        val code = withoutCommentsAndText(source)
        // a string that is only a number is a hidden decimal literal (BigDecimal("0.05")); other text may hold digits
        val hidden = wholeNumberString.findAll(code).map { it.value.trim('"', ' ') }.toList()
        val stripped = code.replace(Regex("\"[^\"\\n]*\""), "\"\"")
        return (number.findAll(stripped).map { it.value }.toList() + hidden).filter { it !in allowed }
    }

    @Test
    fun `calculator sources contain no number other than 0, 1 or 100`() {
        val files = Files.list(sourceDir).use { s -> s.filter { it.toString().endsWith(".kt") }.toList() }
        (files.size >= 5) shouldBe true
        val offences = files.flatMap { f -> literalsIn(Files.readString(f)).map { "${f.fileName}: $it" } }
        offences.shouldBeEmpty()
    }

    @Test
    fun `the scan itself finds a literal`() {
        literalsIn("val x = BigDecimal(\"0.05\") + 3 + 0.5").sorted() shouldBe listOf("0.05", "0.5", "3")
        literalsIn("val y = 100 + 1 // 25\n/* 40 */ val s = \"12 months\"").shouldBeEmpty()
    }
}
