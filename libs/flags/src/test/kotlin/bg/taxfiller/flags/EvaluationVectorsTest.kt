package bg.taxfiller.flags

import bg.taxfiller.flags.evaluation.Bucketing
import bg.taxfiller.flags.evaluation.FlagEvaluator
import bg.taxfiller.flags.model.EvalContext
import bg.taxfiller.flags.model.FlagDefinition
import bg.taxfiller.flags.model.FlagRule
import bg.taxfiller.flags.model.FlagType
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.io.File
import java.time.LocalDate

/** Runs flags/test-vectors.json, the same file packages/flags runs, so both evaluators agree. */
class EvaluationVectorsTest {
    private val vectors: JsonNode = ObjectMapper().readTree(File(System.getProperty("flags.dir"), "test-vectors.json"))

    @Test
    fun `buckets match the shared vectors`() {
        val cases = vectors["buckets"].toList()
        (cases.size > 0) shouldBe true
        cases.forEach { Bucketing.bucket(it["flagKey"].asText(), it["subject"].asText()) shouldBe it["bucket"].asInt() }
    }

    @Test
    fun `evaluations match the shared vectors`() {
        val cases = vectors["evaluations"].toList()
        (cases.size > 0) shouldBe true
        cases.forEach { case ->
            val actual = FlagEvaluator.evaluate(definition(case["definition"]), rule(case["rule"]), context(case["context"]))
            withClue(case["name"].asText()) { actual shouldBe expected(case["expected"]) }
        }
    }

    @Test
    fun `a bucket is always between 0 and 99 and stable`() {
        (1..500).forEach {
            val first = Bucketing.bucket("area.thing", "subject-$it")
            (first in 0..99) shouldBe true
            Bucketing.bucket("area.thing", "subject-$it") shouldBe first
        }
    }

    @Test
    fun `a rollout of 30 percent lands near 30 percent of subjects`() {
        val rule = FlagRule(percentage = 30)
        val definition = FlagDefinition("area.thing", "d", "o", FlagType.BOOLEAN, false, false, LocalDate.of(2030, 1, 1))
        val on = (1..2000).count { FlagEvaluator.evaluate(definition, rule, EvalContext("subject-$it")) == true }
        (on in 500..700) shouldBe true
    }

    private fun withClue(
        clue: String,
        block: () -> Unit,
    ) {
        try {
            block()
        } catch (e: AssertionError) {
            throw AssertionError("$clue: ${e.message}", e)
        }
    }

    private fun expected(node: JsonNode): Any = if (node.isBoolean) node.asBoolean() else node.asText()

    private fun definition(node: JsonNode): FlagDefinition {
        val type = FlagType.fromCode(node["type"].asText())!!
        return FlagDefinition(
            key = node["key"].asText(),
            description = "vector",
            owner = "test",
            type = type,
            default = expected(node["default"]),
            client = false,
            removeBy = LocalDate.of(2030, 1, 1),
            variants = node["variants"]?.map { it.asText() }.orEmpty(),
        )
    }

    private fun rule(node: JsonNode): FlagRule? =
        if (node.isNull) {
            null
        } else {
            FlagRule(
                everyone = node["everyone"].asBoolean(),
                percentage = node["percentage"].takeIf { it.isInt }?.asInt(),
                allowList = node["allowList"].map { it.asText() }.toSet(),
                roles = node["roles"].map { it.asText() }.toSet(),
                variant = node["variant"].takeIf { it.isTextual }?.asText(),
            )
        }

    private fun context(node: JsonNode): EvalContext =
        EvalContext(node["subject"].takeIf { it.isTextual }?.asText(), node["roles"].map { it.asText() }.toSet())
}
