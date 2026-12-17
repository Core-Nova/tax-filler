package bg.taxfiller.jurisdictions.bg.y2026

import bg.taxfiller.jurisdictions.bg.TestPacks
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.yaml.snakeyaml.Yaml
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
        Cases.messages.stepRelief("no_such_relief").bg shouldBe "Облекчение: no_such_relief"
        Cases.messages.stepRelief("children").bg shouldBe "Облекчение за деца"
        Cases.messages.stepIncome("RENT").en shouldBe "Rental income"
    }

    @Test
    fun `every relief line of every BG pack has its own text in every pack language`() {
        listOf(TestPacks.bg2025, TestPacks.bg2026).forEach { pack ->
            val languages = pack.header.languages
            val messages = Yaml().load<Map<String, Any?>>(pack.read("messages.yaml")!!.toString(Charsets.UTF_8))
            val steps = messages["steps"] as Map<*, *>
            val params = Yaml().load<Map<String, Any?>>(pack.read("parameters.yaml")!!.toString(Charsets.UTF_8))
            val order =
                (params["parameters"] as List<*>)
                    .map { it as Map<*, *> }
                    .first { it["key"] == "relief.order" }["list"] as List<*>
            (order.size >= 9) shouldBe true
            order.forEach { key ->
                val text = steps["relief.$key"] as? Map<*, *>
                (text != null) shouldBe true
                languages.forEach { lang ->
                    val label = text!![lang]?.toString().orEmpty()
                    label.isNotBlank() shouldBe true
                    label.contains("_") shouldBe false
                }
            }
        }
    }
}
