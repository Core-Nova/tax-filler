package bg.taxfiller.filing.unit

import bg.taxfiller.filing.mapper.ReturnSummaryMapper
import bg.taxfiller.filing.model.StoredComputation
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.time.Instant

/** AF60: the plain summary is read from the engine's stored result only (made-up numbers, no person). */
class ReturnSummaryMapperTest {
    private val case = aCase()

    private fun stored(result: String) =
        StoredComputation(case.id, case.version, "2026.0.24", null, Instant.parse("2027-02-10T09:00:00Z"), Json.tree(result))

    @Test
    fun `incomes are grouped by category with the label of the engine's step, reliefs with an allowed amount only`() {
        val summary =
            ReturnSummaryMapper.toResponse(
                case,
                stored(
                    """
                    {"currency":"EUR","incomes":[
                       {"id":"inc-1","category":"EMPLOYMENT","gross":"1000.00"},
                       {"id":"inc-2","category":"FREELANCE","gross":"300.50"},
                       {"id":"inc-3","category":"EMPLOYMENT","gross":"200.00"}],
                     "reliefs":[{"key":"children","allowed":"50.00"},{"key":"donations","allowed":"0.00"}],
                     "tax":{"withheld":"120.00","result":"12.34"},
                     "steps":[{"id":"income.inc-1","label":{"bg":"Т","en":"Salary"}},
                              {"id":"relief.children","label":{"bg":"Д","en":"Children"}}],
                     "verify":["children.amount.one"]}
                    """.trimIndent(),
                ),
            )
        summary.incomes.map { Triple(it.kind, it.label?.get("en"), it.amount) } shouldBe
            listOf(Triple("employment", "Salary", "1200.00"), Triple("freelance", null, "300.50"))
        summary.reliefs.map { Triple(it.key, it.label?.get("en"), it.amount) } shouldBe listOf(Triple("children", "Children", "50.00"))
        summary.withheld shouldBe "120.00"
        summary.result.kind shouldBe "to_pay"
        summary.result.amount shouldBe "12.34"
        summary.verify shouldBe listOf("children.amount.one")
        summary.packVersion shouldBe "2026.0.24"
        summary.current shouldBe true
    }

    @Test
    fun `the result is a refund below zero, nothing at zero, and missing amounts read as zero`() {
        ReturnSummaryMapper.resultOf(Json.tree("""{"tax":{"result":"-7.10"}}""")).let {
            it.kind shouldBe "refund"
            it.amount shouldBe "7.10"
        }
        ReturnSummaryMapper.resultOf(Json.tree("""{"tax":{"result":"0.00"}}""")).kind shouldBe "nothing"
        val empty = ReturnSummaryMapper.toResponse(case.copy(version = case.version + 1), stored("""{"tax":{}}"""))
        empty.withheld shouldBe "0.00"
        empty.result.kind shouldBe "nothing"
        empty.incomes shouldBe emptyList()
        empty.current shouldBe false
        empty.currency shouldBe case.currency
    }
}
