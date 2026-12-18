package bg.taxfiller.engine

import bg.taxfiller.engine.model.CaseInput
import bg.taxfiller.engine.rules.Adapters
import bg.taxfiller.engine.rules.PackPaths
import bg.taxfiller.engine.rules.RulePacks
import bg.taxfiller.engine.service.ComputationService
import bg.taxfiller.jurisdiction.CountryCode
import bg.taxfiller.jurisdiction.JurisdictionRegistry
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.module.kotlin.registerKotlinModule
import io.kotest.matchers.collections.shouldContain
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Test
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
    /** The tax year of the folder the case is in (`golden/BG/<year>`); not written in the file. */
    val taxYear: Int = 0,
) {
    override fun toString() = name
}

/**
 * The golden cases of every BG year (the yaml files in `src/test/resources/golden/BG/<year>`, 2025 and 2026) run through
 * the service, each against the pack of its folder's year, the way a
 * request does (CY04): the interview keeps the answers that still apply, the BG adapter is found through the
 * JurisdictionRegistry (runtimeOnly), and the response body is compared. Status stays `engineering` until an
 * accountant signs a case off.
 */
class GoldenCasesTest {
    @ParameterizedTest(name = "{0}")
    @MethodSource("cases")
    fun `case matches its expected values`(case: GoldenCase) {
        assertEquals("engineering", case.status, "a case is signed off by an accountant, not by an engineer")
        val computation = service.compute(PackPaths.of(case.taxYear), case.input)
        val json = mapper.valueToTree<com.fasterxml.jackson.databind.JsonNode>(computation.document)
        case.expected.forEach { (pointer, value) ->
            val node = json.at(pointer)
            assertFalse(node.isMissingNode, "${case.name}: no value at $pointer")
            assertEquals(value, node.asText(), "${case.name}: $pointer")
        }
        case.issueCodes?.let { computation.issues.map { it.code }.sorted() shouldBe it.sorted() }
    }

    @Test
    fun `an impossible month count is dropped by the interview, so the self-insured case misses the answer`() {
        val answers =
            mapOf(
                "S1" to listOf("freelance"),
                "S2" to "yes",
                "S3" to "no",
                "S4" to "no",
                "F1" to "civil",
                "F2" to listOf("individuals"),
                "F3" to "yes",
                "F4" to "none",
                "F5" to "1000.00",
                "F6" to "500.00",
                "F7" to 13,
            ) + listOf("L3", "L4", "L5", "L6", "L7", "L8", "L9", "L10").associateWith { "no" }
        val computation = service.compute(PackPaths.of(YEAR), CaseInput(answers = answers))
        computation.issues.map { it.code } shouldContain "answer_missing"
    }

    companion object {
        private const val YEAR = 2026
        private val YEARS = listOf(2025, YEAR)
        private val mapper = ObjectMapper().registerKotlinModule()
        private val packs = RulePacks()
        private val registry = JurisdictionRegistry.load(countries = setOf(CountryCode.of("BG")))
        private val service = ComputationService(Adapters(registry, packs), packs)

        @JvmStatic
        fun cases(): List<GoldenCase> {
            val resolver =
                org.springframework.core.io.support
                    .PathMatchingResourcePatternResolver()
            return YEARS.flatMap { year ->
                resolver
                    .getResources("classpath:golden/BG/$year/*.yaml")
                    .sortedBy { it.filename }
                    .map { res ->
                        val tree: Any = res.inputStream.use { Yaml().load(it.reader(Charsets.UTF_8)) }
                        mapper.convertValue(tree, GoldenCase::class.java).copy(taxYear = year)
                    }
            }
        }
    }

    @Test
    fun `there are at least thirty cases of 2026 and eight of 2025, each still an engineering case`() {
        val all = cases()
        (all.count { it.taxYear == YEAR } >= 30) shouldBe true
        (all.count { it.taxYear == 2025 } >= 8) shouldBe true
        all.all { it.status == "engineering" } shouldBe true
        all.groupBy { it.taxYear }.values.forEach { year -> year.map { it.name }.toSet().size shouldBe year.size }
    }
}
