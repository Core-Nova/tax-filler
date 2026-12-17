package bg.taxfiller.engine.rules.y2026

import bg.taxfiller.engine.model.CaseInput
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.module.kotlin.registerKotlinModule
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.MethodSource
import org.yaml.snakeyaml.Yaml

/** One worked case: the input, selected result values by JSON pointer, and optionally the exact set of issue codes. */
data class GoldenCase(
    val name: String,
    val status: String,
    val input: CaseInput,
    val expected: Map<String, String>,
    val issueCodes: List<String>? = null,
) {
    override fun toString() = name
}

/**
 * The golden cases of 2026 (the yaml files in `src/test/resources/golden/BG/2026`) run through the calculator the
 * way the service does. Status stays `engineering` until an accountant signs a case off.
 */
class GoldenCasesTest {
    @ParameterizedTest(name = "{0}")
    @MethodSource("cases")
    fun `case matches its expected values`(case: GoldenCase) {
        assertEquals("engineering", case.status, "a case is signed off by an accountant, not by an engineer")
        val computation = Cases.compute(case.input)
        val json = mapper.valueToTree<com.fasterxml.jackson.databind.JsonNode>(computation)
        case.expected.forEach { (pointer, value) ->
            val node = json.at(pointer)
            assertFalse(node.isMissingNode, "${case.name}: no value at $pointer")
            assertEquals(value, node.asText(), "${case.name}: $pointer")
        }
        case.issueCodes?.let { computation.issues.map { it.code }.sorted() shouldBe it.sorted() }
    }

    companion object {
        private val mapper = ObjectMapper().registerKotlinModule()

        @JvmStatic
        fun cases(): List<GoldenCase> {
            val resolver =
                org.springframework.core.io.support
                    .PathMatchingResourcePatternResolver()
            return resolver
                .getResources("classpath:golden/BG/2026/*.yaml")
                .sortedBy { it.filename }
                .map { res ->
                    val tree: Any = res.inputStream.use { Yaml().load(it.reader(Charsets.UTF_8)) }
                    mapper.convertValue(tree, GoldenCase::class.java)
                }
        }
    }

    @org.junit.jupiter.api.Test
    fun `there are at least thirty cases and each is still an engineering case`() {
        val all = cases()
        (all.size >= 30) shouldBe true
        all.all { it.status == "engineering" } shouldBe true
        all.map { it.name }.toSet().size shouldBe all.size
    }
}
