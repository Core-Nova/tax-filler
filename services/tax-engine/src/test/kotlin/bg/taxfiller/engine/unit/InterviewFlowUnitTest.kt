package bg.taxfiller.engine.unit

import bg.taxfiller.engine.rules.Conditions
import bg.taxfiller.engine.rules.DocumentField
import bg.taxfiller.engine.rules.DocumentOption
import bg.taxfiller.engine.rules.DocumentRule
import bg.taxfiller.engine.rules.DocumentRules
import bg.taxfiller.engine.rules.Interview
import bg.taxfiller.engine.rules.Outcome
import bg.taxfiller.engine.rules.Question
import bg.taxfiller.engine.rules.QuestionType
import bg.taxfiller.engine.rules.RulePack
import bg.taxfiller.engine.rules.Validation
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.nulls.shouldBeNull
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import org.junit.jupiter.api.Test
import java.math.BigDecimal

/** A made-up year 2031 with three blocks, a conditional question, a stand-in for every answer type and two outcomes. */
private const val FLOW_PACK =
    """
taxYear: 2031
version: '2031.1.0'
currency: EUR
blocks:
  - { key: b1, title: { bg: 'Първи', en: 'First' }, guide: { bg: 'Старт', en: 'Start' } }
  - { key: b2, title: { bg: 'Втори', en: 'Second' } }
  - { key: b3, title: { bg: 'Трети', en: 'Third' } }
questions:
  - key: Q1
    block: b1
    type: SINGLE
    text: { bg: 'Първи?', en: 'First?' }
    options:
      - { value: 'yes', label: { bg: 'Да', en: 'Yes' } }
      - { value: 'no', label: { bg: 'Не', en: 'No' } }
  - key: Q2
    block: b1
    type: MULTI
    when: { eq: [Q1, 'yes'] }
    text: { bg: 'Кои?', en: 'Which?' }
    options:
      - { value: x, label: { bg: 'Х', en: 'X' } }
      - { value: y, label: { bg: 'Й', en: 'Y' } }
      - { value: none, exclusive: true, label: { bg: 'Нищо', en: 'None' } }
  - { key: Q3, block: b2, type: DATE, text: { bg: 'Кога?', en: 'When?' } }
  - { key: Q4, block: b2, type: TEXT, maxLength: 5, text: { bg: 'Бележка?', en: 'Note?' } }
  - { key: Q5, block: b2, type: COUNTRY, text: { bg: 'Държава?', en: 'Country?' } }
  - { key: Q6, block: b2, type: MONEY, min: 10, max: 20, text: { bg: 'Колко?', en: 'How much?' } }
  - { key: Q7, block: b3, type: TEXT, when: { eq: [Q1, 'yes'] }, text: { bg: 'Още?', en: 'More?' } }
outcomes:
  - key: o_none
    when: { eq: [Q1, 'no'] }
    needsReturn: false
    reason: noReturn
    title: { bg: 'Няма', en: 'None' }
    text: { bg: 'Не подавате', en: 'No return' }
  - key: o_none_too
    when: { eq: [Q1, 'no'] }
    needsReturn: false
    reason: noReturn
    title: { bg: 'Няма 2', en: 'None 2' }
    text: { bg: 'Не подавате 2', en: 'No return 2' }
  - key: o_hand
    when: { any: [{ eq: [Q5, 'XX'] }, { eq: [Q1, 'unsure'] }] }
    needsReturn: true
    reason: handoff
    title: { bg: 'Счетоводител', en: 'Accountant' }
    text: { bg: 'Нужен е', en: 'Needed' }
"""

private val ALL_BUT_Q1 = mapOf("Q3" to "2031-05-01", "Q4" to "abc", "Q5" to "BG", "Q6" to "15.00")

/** What the interview asks next, what it keeps and what it retires, step by step on a made-up pack. */
class InterviewFlowUnitTest {
    private val pack = RulePack.parse(FLOW_PACK.byteInputStream())
    private val interview = Interview(pack, "sum")

    @Test
    fun `an empty interview asks the first question, starts its block and counts the applicable ones`() {
        val step = interview.next(emptyMap())
        step.question!!.key shouldBe "Q1"
        step.done shouldBe false
        step.previous.shouldBeNull()
        step.progress.answered shouldBe 0
        step.progress.total shouldBe 5
        step.blockStart shouldBe true
        step.obsolete.shouldBeEmpty()
        step.outcome.shouldBeNull()
        step.outcomeQuestion.shouldBeNull()
        step.page.shouldBeNull()
        step.packVersion shouldBe "2031.1.0"
        step.packChecksum shouldBe "sum"
        step.schemaVersion shouldBe 1
        step.blocks.map { it.key to it.state } shouldContainExactly listOf("b1" to "current", "b2" to "todo")
        step.blocks
            .first()
            .guide!!
            .byLanguage["en"] shouldBe "Start"
        step.blocks
            .last()
            .guide
            .shouldBeNull()
    }

    @Test
    fun `an answer opens the questions that hang on it, and the next one is not the start of its block`() {
        val step = interview.next(mapOf("Q1" to "yes"))
        step.question!!.key shouldBe "Q2"
        step.previous shouldBe "Q1"
        step.progress.answered shouldBe 1
        step.progress.total shouldBe 7
        step.blockStart shouldBe false
        step.blocks.map { it.key } shouldContainExactly listOf("b1", "b2", "b3")
    }

    @Test
    fun `a block with no applicable question is not listed, a finished one is done and the first open one is current`() {
        interview.next(mapOf("Q1" to "no")).blocks.map { it.key } shouldContainExactly listOf("b1", "b2")
        val step = interview.next(mapOf("Q1" to "yes", "Q2" to listOf("x")))
        step.blocks.map { it.key to it.state } shouldContainExactly listOf("b1" to "done", "b2" to "current", "b3" to "todo")
        step.question!!.key shouldBe "Q3"
        step.blockStart shouldBe true
        step.previous shouldBe "Q2"
    }

    @Test
    fun `at revisits an answered question or names the current one, anything else is ignored`() {
        val answers = mapOf("Q1" to "yes", "Q2" to listOf("x"))
        interview.next(answers, at = "Q1").question!!.key shouldBe "Q1"
        interview.next(answers, at = "Q1").previous.shouldBeNull()
        interview.next(answers, at = "Q2").question!!.key shouldBe "Q2"
        interview.next(answers, at = "Q2").previous shouldBe "Q1"
        interview.next(answers, at = "Q3").question!!.key shouldBe "Q3"
        interview.next(answers, at = "Q4").question!!.key shouldBe "Q3"
        interview.next(answers, at = "GHOST").question!!.key shouldBe "Q3"
        interview.next(mapOf("Q1" to "no"), at = "Q2").question!!.key shouldBe "Q3"
    }

    @Test
    fun `the block view lists every applicable question of the shown question's block, and only for view block`() {
        val answers = mapOf("Q1" to "yes")
        interview.next(answers, view = "block").page!!.block shouldBe "b1"
        interview
            .next(answers, view = "block")
            .page!!
            .questions
            .map { it.key } shouldContainExactly listOf("Q1", "Q2")
        interview
            .next(answers + ("Q2" to listOf("x")), view = "block")
            .page!!
            .questions
            .map { it.key } shouldContainExactly
            listOf("Q3", "Q4", "Q5", "Q6")
        interview.next(answers, view = "page").page.shouldBeNull()
        interview.next(answers, view = null).page.shouldBeNull()
        interview.next(mapOf("Q1" to "no") + ALL_BUT_Q1, view = "block").page.shouldBeNull()
    }

    @Test
    fun `a finished interview has no question, points back at the last answer and shows the outcome that holds`() {
        val step = interview.next(mapOf("Q1" to "no") + ALL_BUT_Q1)
        step.done shouldBe true
        step.question.shouldBeNull()
        step.previous shouldBe "Q6"
        step.progress.answered shouldBe 5
        step.progress.total shouldBe 5
        step.blockStart shouldBe false
        step.blocks.map { it.state }.distinct() shouldContainExactly listOf("done")
        step.outcome!!.key shouldBe "o_none"
        step.outcomeQuestion shouldBe "Q1"
    }

    @Test
    fun `an outcome that needs a return wins over one that does not, and the deciding question is the last one it reads`() {
        val step = interview.next(mapOf("Q1" to "no") + ALL_BUT_Q1 + ("Q5" to "XX"))
        step.outcome!!.key shouldBe "o_hand"
        step.outcome!!.needsReturn shouldBe true
        step.outcomeQuestion shouldBe "Q5"
    }

    @Test
    fun `no outcome is shown while a question is left, and none when no condition holds`() {
        interview.next(mapOf("Q1" to "no", "Q3" to "2031-05-01")).outcome.shouldBeNull()
        val step = interview.next(mapOf("Q1" to "yes", "Q2" to listOf("x"), "Q7" to "t") + ALL_BUT_Q1)
        step.done shouldBe true
        step.outcome.shouldBeNull()
        step.outcomeQuestion.shouldBeNull()
    }

    @Test
    fun `a stale answer is reported obsolete, an unknown key or an empty answer is not`() {
        val step = interview.next(mapOf("Q1" to "no", "Q2" to listOf("x"), "Q7" to "text", "GHOST" to "x", "Q3" to null))
        step.obsolete shouldContainExactly listOf("Q2", "Q7")
        interview.next(mapOf("Q1" to "no", "Q2" to null)).obsolete.shouldBeEmpty()
        interview.next(mapOf("Q1" to "yes", "Q2" to listOf("x"))).obsolete.shouldBeEmpty()
    }

    @Test
    fun `an invalid answer does not count, so the question stays open`() {
        val step = interview.next(mapOf("Q1" to "no", "Q3" to "2031-05-01", "Q4" to "toolong", "Q5" to "BG"))
        step.question!!.key shouldBe "Q4"
        step.progress.answered shouldBe 3
        interview.effective(mapOf("Q1" to "no", "Q4" to "toolong")) shouldBe mapOf("Q1" to "no")
        interview.unanswered(mapOf("Q1" to "no", "Q4" to "toolong")).map { it.key } shouldContainExactly listOf("Q3", "Q4", "Q5", "Q6")
    }

    @Test
    fun `a single option stored for a multi choice question is read as a list of it`() {
        interview.effective(mapOf("Q1" to "yes", "Q2" to "x"))["Q2"] shouldBe listOf("x")
        interview.effective(mapOf("Q1" to "yes", "Q2" to listOf("x", "y")))["Q2"] shouldBe listOf("x", "y")
        interview.effective(mapOf("Q1" to "yes", "Q2" to "zzz")).containsKey("Q2") shouldBe false
    }
}

/** Every answer check of the interview at its edges, on the made-up pack. */
class InterviewValidationUnitTest {
    private val interview = Interview(RulePack.parse(FLOW_PACK.byteInputStream()))
    private val defaults = Interview(UnitFixtures.pack())

    private fun code(
        key: String,
        value: Any?,
        on: Interview = interview,
    ) = (on.validate(key, value) as? Validation.Invalid)?.code

    @Test
    fun `a multi choice is a list of known options, each once, and an exclusive one stands alone`() {
        interview.validate("Q2", listOf("x")) shouldBe Validation.Ok
        interview.validate("Q2", listOf("x", "y")) shouldBe Validation.Ok
        interview.validate("Q2", listOf("none")) shouldBe Validation.Ok
        code("Q2", "x") shouldBe "not_a_list"
        code("Q2", emptyList<String>()) shouldBe "required"
        code("Q2", listOf("x", "x")) shouldBe "duplicate_option"
        code("Q2", listOf("x", "nope")) shouldBe "not_an_option"
        code("Q2", listOf("x", "none")) shouldBe "exclusive_option"
        code("Q2", listOf("none", "x")) shouldBe "exclusive_option"
    }

    @Test
    fun `a money amount stays between its own bounds, both ends included`() {
        interview.validate("Q6", "10") shouldBe Validation.Ok
        interview.validate("Q6", "20") shouldBe Validation.Ok
        interview.validate("Q6", BigDecimal("20.00")) shouldBe Validation.Ok
        code("Q6", "9.99") shouldBe "too_small"
        code("Q6", "20.01") shouldBe "too_large"
        code("Q6", BigDecimal("15.000")) shouldBe "too_many_decimals"
        code("Q6", "15.001") shouldBe "too_many_decimals"
    }

    @Test
    fun `without bounds money runs from zero to one billion and a percent to one hundred`() {
        defaults.validate("A2", "0") shouldBe Validation.Ok
        defaults.validate("A2", "1000000000") shouldBe Validation.Ok
        defaults.validate("A2", 7L) shouldBe Validation.Ok
        defaults.validate("A2", BigDecimal("12.34")) shouldBe Validation.Ok
        code("A2", "1000000000.01", defaults) shouldBe "too_large"
        code("A2", "1234567890123", defaults) shouldBe "not_a_number"
        code("A2", "1.1234567", defaults) shouldBe "not_a_number"
        code("A2", true, defaults) shouldBe "not_a_number"
        defaults.validate("A4", "0") shouldBe Validation.Ok
        defaults.validate("A4", "100") shouldBe Validation.Ok
        code("A4", "100.5", defaults) shouldBe "too_large"
    }

    @Test
    fun `a number is whole, trailing zeros do not matter, and zero is the lowest`() {
        defaults.validate("A3", "0") shouldBe Validation.Ok
        defaults.validate("A3", "5.0") shouldBe Validation.Ok
        defaults.validate("A3", 3) shouldBe Validation.Ok
        code("A3", "2.50", defaults) shouldBe "not_a_whole_number"
        code("A3", BigDecimal("-1"), defaults) shouldBe "too_small"
    }

    @Test
    fun `a country is two capital letters`() {
        interview.validate("Q5", "BG") shouldBe Validation.Ok
        code("Q5", "bg") shouldBe "not_a_country"
        code("Q5", "BGR") shouldBe "not_a_country"
        code("Q5", "B") shouldBe "not_a_country"
        code("Q5", 12) shouldBe "not_a_country"
    }

    @Test
    fun `a text is trimmed, not empty, not too long and free of control characters, a line break excepted`() {
        interview.validate("Q4", "12345") shouldBe Validation.Ok
        interview.validate("Q4", " 12345 ") shouldBe Validation.Ok
        interview.validate("Q4", "a\nb") shouldBe Validation.Ok
        code("Q4", "123456") shouldBe "too_long"
        code("Q4", "   ") shouldBe "required"
        code("Q4", "a\u0001b") shouldBe "invalid_characters"
        code("Q4", "a\tb") shouldBe "invalid_characters"
        code("Q4", 5) shouldBe "not_text"
        interview.validate("Q7", "x".repeat(500)) shouldBe Validation.Ok
        code("Q7", "x".repeat(501)) shouldBe "too_long"
    }

    @Test
    fun `a date is a real day written as year-month-day between 1900 and 2100`() {
        interview.validate("Q3", "2031-05-01") shouldBe Validation.Ok
        interview.validate("Q3", "1900-01-01") shouldBe Validation.Ok
        interview.validate("Q3", "2100-12-31") shouldBe Validation.Ok
        code("Q3", "1899-12-31") shouldBe "out_of_range"
        code("Q3", "2101-01-01") shouldBe "out_of_range"
        code("Q3", "2031-02-30") shouldBe "not_a_date"
        code("Q3", "2031-5-1") shouldBe "not_a_date"
        code("Q3", "01.05.2031") shouldBe "not_a_date"
        code("Q3", 20310501) shouldBe "not_a_date"
    }
}

/** The condition language of "ask this when", one operator at a time. */
class ConditionsUnitTest {
    private fun holds(
        cond: String,
        answers: Map<String, Any?> = emptyMap(),
    ) = Conditions.holds(UnitFixtures.tree(cond), answers)

    @Test
    fun `eq compares the answer as text and an unanswered question never matches`() {
        holds("""{"eq":["A","yes"]}""", mapOf("A" to "yes")) shouldBe true
        holds("""{"eq":["A","yes"]}""", mapOf("A" to "no")) shouldBe false
        holds("""{"eq":["A","5"]}""", mapOf("A" to 5)) shouldBe true
        holds("""{"eq":["A","yes"]}""", mapOf("A" to null)) shouldBe false
        holds("""{"eq":["A","yes"]}""") shouldBe false
        holds("""{"eq":["A","null"]}""") shouldBe false
    }

    @Test
    fun `in matches one of the listed values`() {
        holds("""{"in":["A",["x","y"]]}""", mapOf("A" to "y")) shouldBe true
        holds("""{"in":["A",["x","y"]]}""", mapOf("A" to "z")) shouldBe false
        holds("""{"in":["A",["x","y"]]}""") shouldBe false
        holds("""{"in":["A",[]]}""", mapOf("A" to "x")) shouldBe false
    }

    @Test
    fun `includes looks into a list answer and equals a single stored option`() {
        holds("""{"includes":["A","x"]}""", mapOf("A" to listOf("y", "x"))) shouldBe true
        holds("""{"includes":["A","x"]}""", mapOf("A" to listOf("y"))) shouldBe false
        holds("""{"includes":["A","x"]}""", mapOf("A" to listOf(null, "y"))) shouldBe false
        holds("""{"includes":["A","x"]}""", mapOf("A" to "x")) shouldBe true
        holds("""{"includes":["A","x"]}""", mapOf("A" to "xx")) shouldBe false
        holds("""{"includes":["A","7"]}""", mapOf("A" to 7)) shouldBe false
        holds("""{"includes":["A","x"]}""") shouldBe false
    }

    @Test
    fun `answered needs a value, and not, all and any combine conditions`() {
        holds("""{"answered":"A"}""", mapOf("A" to "")) shouldBe true
        holds("""{"answered":"A"}""", mapOf("A" to null)) shouldBe false
        holds("""{"answered":"A"}""") shouldBe false
        holds("""{"not":{"answered":"A"}}""") shouldBe true
        holds("""{"not":{"answered":"A"}}""", mapOf("A" to 1)) shouldBe false
        val answers = mapOf("A" to "1", "B" to "2")
        holds("""{"all":[{"eq":["A","1"]},{"eq":["B","2"]}]}""", answers) shouldBe true
        holds("""{"all":[{"eq":["A","1"]},{"eq":["B","3"]}]}""", answers) shouldBe false
        holds("""{"any":[{"eq":["A","9"]},{"eq":["B","2"]}]}""", answers) shouldBe true
        holds("""{"any":[{"eq":["A","9"]},{"eq":["B","3"]}]}""", answers) shouldBe false
        holds("""{"all":[]}""") shouldBe true
        holds("""{"any":[]}""") shouldBe false
    }

    @Test
    fun `a condition has one operator that exists`() {
        shouldThrow<IllegalArgumentException> { holds("""{"eq":["A","1"],"in":["A",["1"]]}""") }.message shouldContain
            "exactly one operator"
        shouldThrow<IllegalArgumentException> { holds("""["eq"]""") }.message shouldContain "exactly one operator"
        shouldThrow<IllegalArgumentException> { holds("""{}""") }.message shouldContain "exactly one operator"
        shouldThrow<IllegalArgumentException> { holds("""{"xor":["A"]}""") }.message shouldContain "unknown condition operator 'xor'"
        shouldThrow<IllegalArgumentException> { Conditions.referencedKeys(UnitFixtures.tree("""{"xor":["A"]}""")) }.message shouldContain
            "unknown condition operator 'xor'"
    }

    @Test
    fun `the keys a condition reads are found through every operator`() {
        Conditions.referencedKeys(UnitFixtures.tree("""{"eq":["A","1"]}""")) shouldBe setOf("A")
        Conditions.referencedKeys(UnitFixtures.tree("""{"in":["B",["1"]]}""")) shouldBe setOf("B")
        Conditions.referencedKeys(UnitFixtures.tree("""{"includes":["C","1"]}""")) shouldBe setOf("C")
        Conditions.referencedKeys(UnitFixtures.tree("""{"answered":"D"}""")) shouldBe setOf("D")
        Conditions.referencedKeys(UnitFixtures.tree("""{"not":{"answered":"E"}}""")) shouldBe setOf("E")
        Conditions.referencedKeys(UnitFixtures.tree("""{"all":[{"eq":["A","1"]},{"any":[{"answered":"B"},{"eq":["A","2"]}]}]}""")) shouldBe
            setOf("A", "B")
    }
}

/** What the pack file is refused for around outcomes, and the pack lookups on the class path. */
class RulePackOutcomeChecksUnitTest {
    private fun parse(yaml: String) = RulePack.parse(yaml.byteInputStream())

    private fun reason(yaml: String): String {
        val e = shouldThrow<IllegalArgumentException> { parse(yaml) }
        return generateSequence<Throwable>(e) { it.cause }.last().message ?: ""
    }

    @Test
    fun `the flow pack loads with its outcomes in file order`() {
        val pack = parse(FLOW_PACK)
        pack.outcomes.map { it.key } shouldContainExactly listOf("o_none", "o_none_too", "o_hand")
        pack.taxYear shouldBe 2031
        pack.currency shouldBe "EUR"
        pack.blocks.map { it.key } shouldContainExactly listOf("b1", "b2", "b3")
        pack.question("Q6")!!.min shouldBe BigDecimal("10")
        pack.question("Q1")!!.min.shouldBeNull()
    }

    @Test
    fun `two outcomes with one key, an unknown reason or a reason that contradicts needsReturn are refused`() {
        reason(FLOW_PACK.replace("key: o_none_too", "key: o_none")) shouldContain "duplicate outcome keys"
        reason(FLOW_PACK.replace("reason: handoff", "reason: whatever")) shouldContain "has unknown reason whatever"
        reason(FLOW_PACK.replace("needsReturn: true", "needsReturn: false")) shouldContain "does not fit needsReturn=false"
        reason(FLOW_PACK.replaceFirst("needsReturn: false", "needsReturn: true")) shouldContain "does not fit needsReturn=true"
        reason(FLOW_PACK.replace("{ eq: [Q1, 'unsure'] }", "{ eq: [GHOST, 'x'] }")) shouldContain "depends on unknown question GHOST"
    }

    @Test
    fun `a choice question with exactly two options is fine and a one-option one is not`() {
        reason(
            FLOW_PACK.replace(
                "      - { value: y, label: { bg: 'Й', en: 'Y' } }\n      - { value: none, exclusive: true, label: { bg: 'Нищо', en: 'None' } }\n",
                "",
            ),
        ) shouldContain
            "at least two options"
        reason(FLOW_PACK.replace("value: y,", "value: x,")) shouldContain "duplicate options in Q2"
    }

    @Test
    fun `a pack no folder holds is refused by name`() {
        shouldThrow<IllegalArgumentException> {
            RulePack.load(
                bg.taxfiller.jurisdiction.JurisdictionKey
                    .of("ZZ", 1999),
            )
        }.message shouldContain
            "no rule pack for"
    }
}

/** The flags and texts a document rule or a question carries, which the clients read as they are. */
class RuleFlagsUnitTest {
    private val field = DocumentField("name", lt("Име", "Name"), "text", required = true)

    private fun rule(
        type: String,
        scanned: Boolean = false,
        repeatable: Boolean = false,
    ) = DocumentRule(type, lt("Документ", "Document"), lt("Помощ", "Help"), scanned = scanned, repeatable = repeatable)

    @Test
    fun `a document is not scanned and not repeatable unless its rule says so`() {
        val rules =
            DocumentRules(
                listOf(rule("plain"), rule("scan", scanned = true, repeatable = true)),
                mapOf(
                    "plain" to listOf(field),
                    "scan" to listOf(field),
                ),
            )
        rules.fieldsOf("plain")!!.scanned shouldBe false
        rules.fieldsOf("scan")!!.scanned shouldBe true
        rules.fieldsOf("scan")!!.docType shouldBe "scan"
        rules.required(emptyMap()).map { it.repeatable } shouldContainExactly listOf(false, true)
        rules.documents.map { it.scanned } shouldContainExactly listOf(false, true)
        rules.fields.keys shouldBe setOf("plain", "scan")
        field.required shouldBe true
        DocumentField("k", lt("К", "K"), "text").required shouldBe false
        DocumentOption("v", lt("В", "V")).value shouldBe "v"
    }

    private fun refused(r: DocumentRule) =
        shouldThrow<IllegalArgumentException> {
            DocumentRules(listOf(r), mapOf(r.docType to listOf(field))).validate(UnitFixtures.pack())
        }.message

    @Test
    fun `a retired document may have no when, no required and no scanner`() {
        DocumentRules(listOf(rule("old").copy(retired = true)), mapOf("old" to listOf(field))).validate(UnitFixtures.pack())
        refused(rule("old", scanned = true).copy(retired = true)) shouldContain "is retired"
        refused(rule("old").copy(retired = true, `when` = UnitFixtures.tree("""{"answered":"A1"}"""))) shouldContain "is retired"
    }

    @Test
    fun `questions and outcomes keep the optional texts and flags they were given`() {
        val q =
            Question(
                "K",
                "b",
                QuestionType.TEXT,
                lt("В", "Q"),
                help = lt("П", "Help"),
                placeholder = lt("Пл", "Hint"),
                guide = lt("Г", "Guide"),
                min = BigDecimal("1"),
            )
        q.help!!.byLanguage["en"] shouldBe "Help"
        q.placeholder!!.byLanguage["en"] shouldBe "Hint"
        q.guide!!.byLanguage["en"] shouldBe "Guide"
        q.min shouldBe BigDecimal("1")
        val o = Outcome("o", UnitFixtures.tree("""{"answered":"K"}"""), false, "noReturn", lt("З", "T"), lt("Т", "X"), verify = true)
        o.verify shouldBe true
        Outcome("o", o.`when`, false, "noReturn", o.title, o.text).verify.shouldBeNull()
    }
}
