package bg.taxfiller.engine

import bg.taxfiller.engine.rules.ObligationPack
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.DynamicTest
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestFactory

/** One profile of `obligations/BG/2026/profiles.yaml`. */
private data class Profile(
    val name: String,
    val answers: Map<String, Any?>,
    val duties: List<String>,
    val optional: List<String>,
    val hints: List<String>,
    val required: Boolean,
)

/**
 * TX03: every profile of section 1 of the skill filing-obligations-by-person gives exactly the obligations of its row, and
 * the cases people get wrong (section 6) are never answered with silence.
 */
class ObligationProfilesTest {
    @TestFactory
    fun `every profile owes exactly what its row says`(): List<DynamicTest> =
        PROFILES.map { p -> DynamicTest.dynamicTest(p.name) { check(p) } }

    private fun check(p: Profile) {
        val result = ObligationFixtures.evaluate(ObligationFixtures.filled(p.answers))
        val (optional, duties) = result.applies.partition { it.optional }
        assertThat(duties.map { it.obligation.key }).containsExactlyInAnyOrderElementsOf(p.duties)
        assertThat(optional.map { it.obligation.key }).containsExactlyInAnyOrderElementsOf(p.optional)
        assertThat(result.undecided.map { it.obligation.key }).isEmpty()
        assertThat(result.hints.map { it.key }).containsAll(p.hints)
        val returns = ObligationFixtures.PACK.annualReturn.obligations
        assertThat(duties.any { it.obligation.key in returns }).isEqualTo(p.required)
        assertThat(result.applies).allSatisfy { assertThat(it.reasons).describedAs(it.obligation.key).isNotEmpty() }
    }

    @Test
    fun `the profiles together reach every obligation, every hint and every option`() {
        val results = PROFILES.map { ObligationFixtures.evaluate(ObligationFixtures.filled(it.answers)) }
        assertThat(results.flatMap { r -> r.applies.map { it.obligation.key } }.toSet())
            .containsExactlyInAnyOrderElementsOf(ObligationFixtures.PACK.obligations.map { it.key })
        assertThat(results.flatMap { r -> r.hints.map { it.key } }.toSet())
            .containsExactlyInAnyOrderElementsOf(ObligationFixtures.PACK.hints.map { it.key })
    }

    @Test
    fun `no text says that a return or anything else is not needed`() {
        val texts = ObligationFixtures.PACK.annualReturn.let { listOf(it.required, it.undecided, it.notFound) }
        texts.forEach { text ->
            assertThat(text.byLanguage.getValue("bg").lowercase()).doesNotContain("не е нужно", "не трябва", "не дължите")
            assertThat(text.byLanguage.getValue("en").lowercase()).doesNotContain("not needed", "need not", "do not have to")
        }
    }

    private companion object {
        val PROFILES: List<Profile> = load()

        private fun load(): List<Profile> {
            val stream = requireNotNull(ObligationPack::class.java.getResourceAsStream("/obligations/BG/2026/profiles.yaml"))
            val rows: List<Map<String, Any?>> =
                org.yaml.snakeyaml
                    .Yaml()
                    .load(stream.use { it.reader(Charsets.UTF_8).readText() })
            return rows.map { row ->
                Profile(
                    name = row.getValue("profile").toString(),
                    answers = (row["answers"] as Map<*, *>).entries.associate { it.key.toString() to it.value },
                    duties = names(row["duties"]),
                    optional = names(row["optional"]),
                    hints = names(row["hints"]),
                    required = row["status"] != "not_found",
                )
            }
        }

        private fun names(value: Any?): List<String> = (value as? List<*>).orEmpty().map { it.toString() }
    }
}
