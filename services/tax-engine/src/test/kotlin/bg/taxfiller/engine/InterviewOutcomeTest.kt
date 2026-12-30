package bg.taxfiller.engine

import bg.taxfiller.engine.rules.Interview
import bg.taxfiller.engine.rules.InterviewStep
import bg.taxfiller.engine.rules.LocalTextJson
import bg.taxfiller.engine.rules.OUTCOME_REASONS
import bg.taxfiller.engine.rules.PackPaths
import bg.taxfiller.engine.rules.QuestionType
import bg.taxfiller.engine.rules.RulePack
import com.fasterxml.jackson.databind.ObjectMapper
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.collections.shouldContain
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.collections.shouldNotContain
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import org.junit.jupiter.api.Test
import org.yaml.snakeyaml.Yaml

/** S7, the none path (S5, S6) and the end-of-interview outcomes of the 2026 interview, split from [InterviewTest]. */
class InterviewOutcomeTest {
    private val pack = RulePack.load(PackPaths.of(2026))
    private val interview = Interview(pack)
    private val json = ObjectMapper().registerModule(LocalTextJson.module)
    private val noReliefs = INTERVIEW_NO_RELIEFS

    private fun walk(script: Map<String, Any>): List<String> = interview.walkScript(script)

    @Test
    fun `the pack has the none-path questions S5 to S7 in the situation block`() {
        listOf("S5", "S6", "S7").forEach { key -> pack.question(key)!!.block shouldBe "situation" }
        pack.question("S5")!!.type shouldBe QuestionType.MULTI
        pack.question("S6")!!.type shouldBe QuestionType.SINGLE
        pack.question("S7")!!.type shouldBe QuestionType.MULTI
        pack.question("S5")!!.options.map { it.value } shouldContainExactly
            listOf("pension", "student", "parental_leave", "unemployed", "dividends_interest", "other")
        pack.question("S5")!!.options.any { it.exclusive } shouldBe false
        pack.question("S6")!!.options.map { it.value } shouldContainExactly listOf("yes", "no", "unsure")
        pack.question("S7")!!.options.map { it.value } shouldContainExactly listOf("holdings_abroad", "large_loan", "none")
        pack
            .question("S7")!!
            .options
            .first { it.value == "none" }
            .exclusive shouldBe true
        pack.version shouldBe "2026.6.0"
    }

    @Test
    fun `F1 is multi-choice and an answer stored as one option is read as a list of one`() {
        val f1 = pack.question("F1")!!
        f1.type shouldBe QuestionType.MULTI
        // the option values of DX07 are kept, so stored answers keep their meaning
        f1.options.map { it.value } shouldContainExactly listOf("civil", "profession", "lawyer", "craft", "royalties", "farming")
        val stored = mapOf("S1" to listOf("freelance"), "S2" to "yes", "S7" to listOf("none"), "F1" to "farming")
        interview.effective(stored)["F1"] shouldBe listOf("farming")
        // F1 is not asked again, and the farming follow-up still applies to the old answer
        interview.next(stored).question!!.key shouldBe "F1A"
        interview.next(stored + mapOf("F1" to listOf("civil", "royalties"))).question!!.key shouldBe "F2"
    }

    @Test
    fun `the other income path asks O1 and O2 only when S1 includes other sources`() {
        val asked =
            walk(
                mapOf("S1" to listOf("other_sources"), "S2" to "yes", "S3" to "no", "O1" to listOf("interest"), "O2" to "individual") +
                    noReliefs,
            )
        asked.filter { it.startsWith("O") } shouldContainExactly listOf("O1", "O2")
        pack.question("O1")!!.block shouldBe "other"
        walk(mapOf("S1" to listOf("employed"), "S2" to "yes", "S3" to "no", "E1" to "1") + noReliefs).none { it.startsWith("O") } shouldBe
            true
    }

    @Test
    fun `S5 is asked only after none of these at S1`() {
        interview.next(mapOf("S1" to listOf("none"), "S2" to "yes")).question?.key shouldBe "S5"
        val employed = walk(mapOf("S1" to listOf("employed"), "S2" to "yes", "S3" to "no", "E1" to "1") + noReliefs)
        employed shouldNotContain "S5"
        // what is declared whatever the income is asked of everyone (L3-10)
        employed shouldContain "S7"
        val none =
            walk(
                mapOf("S1" to listOf("none"), "S2" to "yes", "S3" to "no", "S5" to listOf("student"), "S7" to listOf("none")) +
                    noReliefs,
            )
        // reliefs are not offered on the none path
        none shouldContainExactly listOf("S1", "S2", "S5", "S7")
    }

    @Test
    fun `S6 is asked only when S5 includes pension or dividends and interest`() {
        val base =
            mapOf("S1" to listOf("none"), "S2" to "yes", "S3" to "no", "S6" to "yes", "S7" to listOf("none")) + noReliefs
        walk(base + mapOf("S5" to listOf("pension"))) shouldContain "S6"
        walk(base + mapOf("S5" to listOf("dividends_interest"))) shouldContain "S6"
        walk(base + mapOf("S5" to listOf("pension", "student"))) shouldContain "S6"
        walk(base + mapOf("S5" to listOf("student", "unemployed", "parental_leave", "other"))) shouldNotContain "S6"
    }

    private fun nonePath(
        s5: List<String>,
        s6: String? = null,
        s7: List<String> = listOf("none"),
    ): InterviewStep {
        val answers = mutableMapOf<String, Any?>("S1" to listOf("none"), "S2" to "yes", "S5" to s5, "S7" to s7)
        s6?.let { answers["S6"] = it }
        return interview.next(answers)
    }

    @Test
    fun `no outcome while a question is left unanswered`() {
        interview.next(mapOf("S1" to listOf("none"), "S2" to "yes", "S5" to listOf("student"))).outcome shouldBe null
        interview.next(emptyMap()).outcome shouldBe null
        // pension needs S6 first
        nonePath(listOf("pension")).outcome shouldBe null
    }

    @Test
    fun `an outcome is returned when the none path is complete`() {
        val step = nonePath(listOf("student"))
        step.done shouldBe true
        step.question shouldBe null
        step.outcome!!.key shouldBe "no_return_student"
        step.outcome!!.needsReturn shouldBe false
        step.outcome!!.verify shouldBe null
        step.previous shouldBe "S7"
    }

    @Test
    fun `the none path ends with an outcome for each situation`() {
        nonePath(listOf("pension"), "no").outcome!!.key shouldBe "no_return_pension"
        // "not sure" is never told that nothing is to be filed (L3-15)
        nonePath(listOf("pension"), "unsure").outcome!!.key shouldBe "abroad_unclear"
        nonePath(listOf("dividends_interest"), "unsure").outcome!!.key shouldBe "abroad_unclear"
        nonePath(listOf("dividends_interest", "student"), "unsure").outcome!!.reason shouldBe "handoff"
        // foreign dividends are declared (чл. 50, ал. 1, т. 3)
        nonePath(listOf("dividends_interest"), "yes").outcome!!.key shouldBe "abroad_unclear"
        nonePath(listOf("parental_leave")).outcome!!.key shouldBe "no_return_maternity"
        nonePath(listOf("unemployed")).outcome!!.verify shouldBe true
        nonePath(listOf("dividends_interest"), "no").outcome!!.key shouldBe "no_return_dividends"
    }

    @Test
    fun `an outcome that needs a return wins over one that does not`() {
        val abroad = nonePath(listOf("pension"), "yes").outcome!!
        abroad.key shouldBe "abroad_pension"
        abroad.needsReturn shouldBe true
        abroad.verify shouldBe true
        // pension from abroad and a student: the return-needed outcome wins although it comes later in file order
        nonePath(listOf("student", "pension"), "yes").outcome!!.key shouldBe "abroad_pension"
        nonePath(listOf("student"), s7 = listOf("large_loan")).outcome!!.key shouldBe "loans_not_covered"
    }

    @Test
    fun `among outcomes that do not need a return the first in file order wins`() {
        nonePath(listOf("unemployed", "student")).outcome!!.key shouldBe "no_return_student"
        nonePath(listOf("dividends_interest", "pension"), "no").outcome!!.key shouldBe "no_return_pension"
    }

    @Test
    fun `no outcome when none holds`() {
        nonePath(listOf("other")).outcome shouldBe null
        nonePath(listOf("other")).done shouldBe true
        nonePath(listOf("student"), s7 = listOf("holdings_abroad")).outcome shouldBe null
        nonePath(listOf("student", "other")).outcome shouldBe null
    }

    @Test
    fun `revisiting an answered question shows the question, not the outcome`() {
        val answers = mapOf("S1" to listOf("none"), "S2" to "yes", "S5" to listOf("student"), "S7" to listOf("none"))
        val step = interview.next(answers, at = "S7")
        step.question!!.key shouldBe "S7"
        step.outcome shouldBe null
    }

    @Test
    fun `employed users get no outcome`() {
        val answers = mapOf("S1" to listOf("employed"), "S2" to "yes", "S3" to "no", "E1" to "1") + noReliefs
        interview.next(answers).outcome shouldBe null
        // a large loan does not end the interview of a person with income: the computation warns instead (L3-10)
        val loan = interview.next(answers + mapOf("S7" to listOf("large_loan")))
        loan.done shouldBe true
        loan.outcome shouldBe null
    }

    /** The loan limits of [year]'s parameters as the text writes them: "10 000", "5 112,92". */
    private fun loanLimits(year: Int): List<String> {
        val bytes = requireNotNull(RulePack::class.java.getResourceAsStream("/rulepacks/BG/$year/parameters.yaml")).use { it.readBytes() }
        val file = Yaml().load<Map<String, Any?>>(bytes.toString(Charsets.UTF_8))
        val limits = (file["parameters"] as List<*>).map { it as Map<*, *> }.filter { it["key"].toString().startsWith("declare.loans.") }
        return limits.map { limit ->
            val (whole, cents) = (limit["value"].toString() + ".").split('.')
            val grouped = whole.dropLast(3) + " " + whole.takeLast(3)
            if (cents.isEmpty()) grouped else "$grouped,$cents"
        }
    }

    @Test
    fun `S7 states the loan limits of the year's parameters, in both years`() {
        loanLimits(2025) shouldContainExactly listOf("10 000", "40 000")
        loanLimits(2026) shouldContainExactly listOf("5 112,92", "20 451,68")
        listOf(2025 to "лв", 2026 to "€").forEach { (year, sign) ->
            val s7 = RulePack.load(PackPaths.of(year)).question("S7")!!
            loanLimits(year).forEach { s7.help!!.byLanguage.getValue("bg") shouldContain "$it $sign" }
        }
    }

    @Test
    fun `every outcome has both languages and a Bulgarian Cyrillic text`() {
        pack.outcomes.isNotEmpty() shouldBe true
        pack.outcomes.forEach { o ->
            o.title.byLanguage
                .getValue("en")
                .isNotBlank() shouldBe true
            o.text.byLanguage
                .getValue("en")
                .isNotBlank() shouldBe true
            Regex("[А-Яа-я]").containsMatchIn(o.text.byLanguage.getValue("bg")) shouldBe true
            Regex("[А-Яа-я]").containsMatchIn(o.title.byLanguage.getValue("bg")) shouldBe true
        }
    }

    @Test
    fun `an outcome that names an unknown question fails at load`() {
        val bad = pack.outcomes.first().copy(`when` = json.readTree("""{"eq":["ZZ","x"]}"""))
        shouldThrow<IllegalArgumentException> { pack.copy(outcomes = listOf(bad)) }
    }

    @Test
    fun `an outcome with an unknown operator fails at load`() {
        val bad = pack.outcomes.first().copy(`when` = json.readTree("""{"bogus":["S1","x"]}"""))
        shouldThrow<IllegalArgumentException> { pack.copy(outcomes = listOf(bad)) }
    }

    @Test
    fun `every outcome has a reason from the closed set that fits needsReturn`() {
        pack.outcomes.forEach { o ->
            (o.reason in OUTCOME_REASONS) shouldBe true
            (o.reason == "noReturn") shouldBe !o.needsReturn
        }
        pack.outcomes.map { it.reason }.toSet() shouldBe OUTCOME_REASONS
    }

    @Test
    fun `an outcome with an unknown reason fails at load`() {
        val bad = pack.outcomes.first().copy(reason = "somethingElse")
        shouldThrow<IllegalArgumentException> { pack.copy(outcomes = listOf(bad)) }
    }

    @Test
    fun `an outcome whose reason contradicts needsReturn fails at load`() {
        val bad = pack.outcomes.first { it.reason == "noReturn" }.copy(needsReturn = true)
        shouldThrow<IllegalArgumentException> { pack.copy(outcomes = listOf(bad)) }
        val bad2 = pack.outcomes.first { it.reason == "handoff" }.copy(needsReturn = false)
        shouldThrow<IllegalArgumentException> { pack.copy(outcomes = listOf(bad2)) }
    }

    @Test
    fun `a rule pack file with an outcome without a reason is refused`() {
        val yaml =
            """
            taxYear: 2026
            version: '9.9.9'
            currency: EUR
            blocks: [{ key: b, title: { bg: 'б', en: 'b' } }]
            questions:
              - { key: Q1, block: b, type: TEXT, text: { bg: 'в', en: 'q' } }
            outcomes:
              - { key: x, when: { answered: Q1 }, needsReturn: false, title: { bg: 'а', en: 'a' }, text: { bg: 'а', en: 'a' } }
            """.trimIndent()
        shouldThrow<Exception> { RulePack.parse(yaml.byteInputStream()) }
        val fixed = yaml.replace("needsReturn: false", "needsReturn: false, reason: noReturn")
        RulePack
            .parse(fixed.byteInputStream())
            .outcomes
            .single()
            .reason shouldBe "noReturn"
    }

    @Test
    fun `golden stop path per reason`() {
        // noReturn: only a scholarship
        nonePath(listOf("student")).outcome!!.reason shouldBe "noReturn"
        // notCovered: a large loan
        nonePath(listOf("student"), s7 = listOf("large_loan")).outcome!!.reason shouldBe "notCovered"
        // handoff: a pension from abroad
        nonePath(listOf("pension"), "yes").outcome!!.reason shouldBe "handoff"
    }

    @Test
    fun `the step names the question that decided the outcome`() {
        nonePath(listOf("pension"), "yes").outcomeQuestion shouldBe "S6"
        nonePath(listOf("student"), s7 = listOf("large_loan")).outcomeQuestion shouldBe "S7"
        nonePath(listOf("student")).outcomeQuestion shouldBe "S7"
        // not set without an outcome
        nonePath(listOf("other")).outcomeQuestion shouldBe null
        interview.next(emptyMap()).outcomeQuestion shouldBe null
    }

    @Test
    fun `duplicate outcome keys fail at load`() {
        shouldThrow<IllegalArgumentException> { pack.copy(outcomes = pack.outcomes + pack.outcomes.first()) }
    }
}
