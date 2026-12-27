package bg.taxfiller.catalogue

import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.io.File

/** The data says what the tax-law skill says: the same services, documents and deadline rules, and as many steps. */
class ServiceCatalogueSkillTest {
    private val catalogue = ClasspathServiceCatalogues().of("BG")!!
    private val sections =
        File(System.getProperty("service-catalogue.skill"))
            .readText()
            .replace("\r\n", "\n")
            .substringBefore("\n## New deadline rules")
            .split("\n### `")
            .drop(1)
            .associateBy { it.substringBefore('`') }

    @Test
    fun `the same services in the same order`() {
        catalogue.services.map { it.key } shouldBe sections.keys.toList()
    }

    @Test
    fun `the same documents to request`() {
        catalogue.services.associate { it.key to it.documents.toSet() } shouldBe sections.mapValues { keysOf(it.value, "Request") }
    }

    @Test
    fun `the same number of steps`() {
        catalogue.services.associate { it.key to it.steps.size } shouldBe
            sections.mapValues { (_, text) -> Regex("(?<= )\\d+\\) ").findAll(text.substringAfter("**Steps:**")).count() }
    }

    @Test
    fun `no deadline rule the skill does not name`() {
        val all = Regex("`([a-z0-9_]+)`").findAll(sections.values.joinToString("\n")).map { it.groupValues[1] }.toSet()
        catalogue.services.flatMap { it.deadlines }.filter { it !in all } shouldBe emptyList()
    }

    private fun keysOf(
        section: String,
        label: String,
    ): Set<String> {
        val text = section.substringAfter("**$label:**").substringBefore("\n- **")
        return Regex("`([a-z0-9_]+)`").findAll(text).map { it.groupValues[1] }.toSet()
    }
}
