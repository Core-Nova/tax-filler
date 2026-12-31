package bg.taxfiller.engine

import bg.taxfiller.engine.rules.Conditions
import bg.taxfiller.engine.rules.Interview
import bg.taxfiller.engine.rules.LocalTextJson
import bg.taxfiller.engine.rules.PackPaths
import bg.taxfiller.engine.rules.QUESTION_SCHEMA_VERSION
import bg.taxfiller.engine.rules.Question
import bg.taxfiller.engine.rules.QuestionType
import bg.taxfiller.engine.rules.RulePack
import bg.taxfiller.engine.rules.Validation
import com.fasterxml.jackson.databind.ObjectMapper
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContain
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.collections.shouldNotContain
import io.kotest.matchers.shouldBe
import io.kotest.matchers.shouldNotBe
import org.junit.jupiter.api.Test

class InterviewTest {
    private val pack = RulePack.load(PackPaths.of(2026))
    private val interview = Interview(pack)
    private val json = ObjectMapper().registerModule(LocalTextJson.module)

    private fun walk(script: Map<String, Any>): List<String> = interview.walkScript(script)

    private val noReliefs = INTERVIEW_NO_RELIEFS

    private fun code(
        key: String,
        value: Any?,
    ) = (interview.validate(key, value) as? Validation.Invalid)?.code

    private fun holds(
        cond: String,
        answers: Map<String, Any?>,
    ) = Conditions.holds(json.readTree(cond), answers)

    @Test
    fun `the rule pack loads and is internally consistent`() {
        pack.taxYear shouldBe 2026
        pack.currency shouldBe "EUR"
        pack.questions.first().key shouldBe "S1"
        // every text exists in both languages
        pack.questions.forEach { q ->
            q.text.byLanguage
                .getValue("bg")
                .isNotBlank() shouldBe true
            q.text.byLanguage
                .getValue("en")
                .isNotBlank() shouldBe true
            q.options.forEach {
                it.label.byLanguage
                    .getValue("bg")
                    .isNotBlank() shouldBe true
            }
        }
    }

    @Test
    fun `Bulgarian question text is Cyrillic, ends with a question mark and has no exclamation marks`() {
        pack.questions.forEach { q ->
            Regex("[А-Яа-я]").containsMatchIn(q.text.byLanguage.getValue("bg")) shouldBe true
            q.text.byLanguage
                .getValue("bg")
                .trim()
                .endsWith("?") shouldBe true
            q.text.byLanguage
                .getValue("bg")
                .contains("!") shouldBe false
            q.text.byLanguage
                .getValue("en")
                .trim()
                .endsWith("?") shouldBe true
        }
    }

    @Test
    fun `the first question asks how the user earned money and allows several answers`() {
        val step = interview.next(emptyMap())
        step.question!!.key shouldBe "S1"
        step.question!!.type shouldBe QuestionType.MULTI
        step.done shouldBe false
        step.progress.answered shouldBe 0
    }

    @Test
    fun `an employee with two children is asked employment and child questions only`() {
        val asked =
            walk(
                mapOf(
                    "S1" to listOf("employed"),
                    "S2" to "yes",
                    "S3" to "yes",
                    "E1" to "1",
                    "L1" to "no",
                    "L2" to "no",
                ) +
                    noReliefs,
            )
        asked shouldContainExactly
            listOf("S1", "S2", "S7", "E1", "E4", "E5", "S4", "S3", "L1", "L2", "L3", "L4", "L5", "L6", "L7", "L8", "L9", "L10")
    }

    @Test
    fun `home repair follow-ups are asked only when it is claimed, and the shared amount only when a co-owner claims`() {
        val base = mapOf("S1" to listOf("employed"), "S2" to "yes", "S3" to "no", "E1" to "1") + noReliefs
        val none = walk(base + mapOf("L9" to "no"))
        none.none { it.startsWith("L9") && it != "L9" } shouldBe true
        val conditions = mapOf("L9E" to "bg", "L9F" to "yes", "L9G" to "yes")
        val own = walk(base + mapOf("L9" to "yes", "L9A" to "no") + conditions)
        own.filter { it.startsWith("L9") } shouldContainExactly listOf("L9", "L9A", "L9E", "L9F", "L9G")
        val shared = walk(base + mapOf("L9" to "yes", "L9A" to "yes", "L9B" to "yes", "L9C" to "300.00") + conditions)
        shared.filter { it.startsWith("L9") } shouldContainExactly listOf("L9", "L9A", "L9B", "L9C", "L9E", "L9F", "L9G")
        val alone = walk(base + mapOf("L9" to "yes", "L9A" to "yes", "L9B" to "no") + conditions)
        alone.filter { it.startsWith("L9") } shouldContainExactly listOf("L9", "L9A", "L9B", "L9E", "L9F", "L9G")
        // the earlier L9D (contractor not a trader) is no longer asked
        own.contains("L9D") shouldBe false
    }

    @Test
    fun `the children question is a yes-no question in reliefs, asked right after S4`() {
        val s3 = pack.question("S3")!!
        s3.block shouldBe "reliefs"
        s3.type shouldBe QuestionType.SINGLE
        s3.options.map { it.value } shouldContainExactly listOf("yes", "no")
        val keys = pack.questions.map { it.key }
        keys.indexOf("S3") shouldBe keys.indexOf("S4") + 1
        // the employer-certificate questions of 2026.0.1 are gone (their facts come from the certificate); the checks of
        // DX16 have new keys, so a stored E2 or E3 answer is never read with another meaning
        pack.question("E2") shouldBe null
        pack.question("E3") shouldBe null
        pack.question("E4")!!.block shouldBe "employment"
        pack.question("E5")!!.block shouldBe "employment"
    }

    @Test
    fun `a self-insured freelancer paid by individuals gets the amount and contribution questions`() {
        val asked =
            walk(
                mapOf(
                    "S1" to listOf("freelance"),
                    "S2" to "yes",
                    "S3" to "no",
                    "F1" to "profession",
                    "F2" to listOf("companies", "individuals"),
                    "F3" to "yes",
                    "F3A" to "pension_health",
                    "F4" to "self",
                    "F5" to "12000.00",
                    "F6A" to "amount",
                    "F6" to "620.20",
                    "F7" to 12,
                ) + noReliefs,
            )
        asked shouldContainExactly
            listOf("S1", "S2", "S7", "F1", "F2", "F3", "F3A", "F4", "F5", "F6A", "F6", "F7", "S4", "S3") + (3..10).map { "L$it" }
        // no child questions without children
        asked shouldNotContain "L1"
    }

    @Test
    fun `the months are asked only below twelve, and no amount when the minimum was paid (L3-08)`() {
        val base =
            mapOf(
                "S1" to listOf("freelance"),
                "S2" to "yes",
                "S3" to "no",
                "F1" to listOf("civil"),
                "F2" to listOf("companies"),
                "F3" to "yes",
                "F3A" to "sickness",
                "F4" to "none",
                "F6A" to "minimum",
                "F7" to 5,
                "F7A" to listOf("8", "9", "10", "11", "12"),
            ) + noReliefs
        walk(base).filter { it.startsWith("F") } shouldContainExactly listOf("F1", "F2", "F3", "F3A", "F4", "F6A", "F7", "F7A")
        walk(base + mapOf("F7" to 12)) shouldNotContain "F7A"
    }

    @Test
    fun `the insurable income from employment is asked only of who is employed and self-insured (L3-06)`() {
        val base =
            mapOf(
                "S1" to listOf("employed", "freelance"),
                "S2" to "yes",
                "S3" to "no",
                "E1" to "1",
                "F1" to listOf("civil"),
                "F2" to listOf("companies"),
                "F3" to "yes",
                "F3A" to "pension_health",
                "F4" to "none",
                "F6A" to "minimum",
                "F7" to 12,
                "F8" to listOf("1", "11"),
                "F8A" to "same",
                "F8B" to "2000.00",
            ) + noReliefs
        walk(base).filter { it.startsWith("F8") } shouldContainExactly listOf("F8", "F8A", "F8B")
        val each = base - "F8B" + mapOf("F8A" to "differs", "F8C1" to "900.00", "F8C11" to "950.00")
        walk(each).filter { it.startsWith("F8") } shouldContainExactly listOf("F8", "F8A", "F8C1", "F8C11")
        walk(base + mapOf("S1" to listOf("freelance"))).none { it.startsWith("F8") } shouldBe true
        walk(base + mapOf("F3" to "no")).none { it.startsWith("F8") } shouldBe true
        // who stops being employed leaves no amounts behind for the computation
        interview.effective(each + mapOf("S1" to listOf("freelance"))).keys.none { it.startsWith("F8") } shouldBe true
    }

    @Test
    fun `answers given before the new questions still count`() {
        val before =
            mapOf(
                "S1" to listOf("freelance", "abroad"),
                "S2" to "yes",
                "F1" to "civil",
                "F3" to "yes",
                "F6" to "800.00",
                "F7" to 5,
                "A4" to "yes",
            )
        // one amount (F6), the count of months and the older question A4 are not retired by questions that have no answer yet
        interview.next(before).obsolete.shouldBeEmpty()
        interview.effective(before).keys shouldBe before.keys
    }

    @Test
    fun `a freelancer paid only by companies is not asked for amounts`() {
        val asked =
            walk(
                mapOf(
                    "S1" to listOf("freelance"),
                    "S2" to "yes",
                    "S3" to "no",
                    "F1" to "civil",
                    "F2" to listOf("companies"),
                    "F3" to "no",
                    "F4" to "withheld",
                ) +
                    noReliefs,
            )
        asked shouldNotContain "F5"
        asked shouldNotContain "F6"
    }

    @Test
    fun `follow-ups appear only for the answer that needs them`() {
        val base = mapOf("S1" to listOf("rent"), "S2" to "yes", "S3" to "no", "R1" to "1") + noReliefs
        val company = walk(base + mapOf("R2" to "company", "R5" to "no"))
        company shouldNotContain "R3"
        company shouldNotContain "R5A"
        val individual =
            walk(base + mapOf("R2" to "individual", "R3" to "6000", "R4" to "some", "R4A" to "300", "R5" to "yes", "R5A" to 50))
        individual shouldContain "R3"
        individual shouldContain "R4A"
        individual shouldContain "R5A"
        val mortgage = walk(base + mapOf("R2" to "company", "R5" to "no", "L7" to "yes", "L7A" to "yes", "L7C" to "no", "L7B" to "no"))
        mortgage shouldContain "L7A"
        mortgage shouldContain "L7B"
        mortgage shouldContain "L7C"
    }

    @Test
    fun `every combination of income types terminates and asks each question at most once`() {
        val types = listOf("employed", "freelance", "rent", "sale", "other_sources", "abroad")
        val everything =
            mapOf(
                "S2" to "yes",
                "S3" to "yes",
                "E1" to "2",
                "E4" to "unsure",
                "E5" to "yes",
                "F1" to listOf("farming", "civil"),
                "F1A" to "other",
                "F2" to listOf("companies", "individuals", "abroad"),
                "S7" to listOf("large_loan"),
                "F3" to "yes",
                "F3A" to "pension_health",
                "F4" to "both",
                "F5" to "100",
                "F6A" to "amount",
                "F6" to "700",
                "F7" to 6,
                "F7A" to listOf("1", "2", "3", "4", "5", "6"),
                "F8" to listOf("1", "2"),
                "F8A" to "differs",
                "F8C1" to "500.00",
                "F8C2" to "700.00",
                "R1" to "2",
                "R2" to "both",
                "R3" to "100",
                "R4" to "all",
                "R4A" to "10",
                "R5" to "yes",
                "R5A" to 25,
                "P1" to listOf("realestate", "securities", "vehicle", "other"),
                "P2" to "lt3",
                "P3" to "yes",
                "P3A" to "no",
                "P4" to "2021-06-30",
                "P7" to "a painting",
                "P5" to listOf("foreign_broker"),
                "P6" to "no",
                "O1" to listOf("interest", "unsure"),
                "O2" to "both",
                "A1" to listOf("salary", "dividends"),
                "A2" to "DE",
                "A3" to "yes",
                "A4" to "yes",
                "S4" to "unsure",
                "L1" to "partly",
                "L1A" to "1000.00",
                "L2" to "yes",
                "L1B" to "0",
                "L3" to "no",
                "L4" to "yes",
                "L5" to "yes",
                "L6" to "yes",
                "L7" to "yes",
                "L7A" to "yes",
                "L7C" to "no",
                "L7B" to "unsure",
                "L8" to "yes",
                "L9" to "yes",
                "L9A" to "yes",
                "L9B" to "yes",
                "L9C" to "300.00",
                "L9E" to "eu_eea",
                "L9F" to "yes",
                "L9G" to "yes",
                "L10" to "no",
            )
        for (mask in 1 until (1 shl types.size)) {
            val picked = types.filterIndexed { i, _ -> mask and (1 shl i) != 0 }
            val asked = walk(everything + mapOf("S1" to picked))
            asked.toSet().size shouldBe asked.size
        }
        // all of them at once asks every question in the pack, except the "none of these" path S5 and S6, and A4, which S7 replaced
        val noneOnly = setOf("S5", "S6", "A4")
        // F8B and F8C1 to F8C12 exclude each other, and an amount is asked only for a ticked month (two here)
        val otherAmounts = listOf("F8B") + (3..12).map { "F8C$it" }
        walk(everything + mapOf("S1" to types)).size shouldBe pack.questions.count { it.key !in noneOnly + otherAmounts }
    }

    @Test
    fun `changing an earlier answer retires the answers that depended on it`() {
        val answers =
            mapOf<String, Any?>("S1" to listOf("rent"), "S2" to "yes", "S7" to listOf("none")) +
                mapOf("S3" to "no", "R1" to "1", "R2" to "individual", "R3" to "5000")
        interview.next(answers).obsolete.shouldBeEmpty()

        // the user goes back and says they were employed, not a landlord
        val changed = answers + mapOf("S1" to listOf("employed"))
        val step = interview.next(changed)
        step.obsolete shouldContainExactly listOf("R1", "R2", "R3")
        step.question!!.key shouldBe "E1"
        // answers that still apply are kept
        step.progress.answered shouldBe 4
    }

    @Test
    fun `a retired answer does not keep its own follow-ups alive`() {
        // R4A hangs on R4, which hangs on R2: once S1 no longer includes rent, all of them go
        val answers =
            mapOf<String, Any?>(
                "S1" to listOf("employed"),
                "S2" to "yes",
                "S3" to "no",
                "R2" to "individual",
                "R4" to "all",
                "R4A" to "100",
            )
        val step = interview.next(answers)
        step.obsolete shouldContainExactly listOf("R2", "R4", "R4A")
    }

    @Test
    fun `progress and block states follow the answers`() {
        val start = interview.next(emptyMap())
        start.blocks.first().state shouldBe "current"
        val mid =
            interview.next(
                mapOf("S1" to listOf("employed"), "S2" to "yes", "S3" to "no", "E1" to "1") +
                    noReliefs.filterKeys { it in setOf("S7", "E4", "E5") },
            )
        mid.blocks.map { it.key to it.state } shouldContainExactly
            listOf("situation" to "done", "employment" to "done", "reliefs" to "current")
        mid.progress.answered shouldBe 7
        (mid.progress.total > mid.progress.answered) shouldBe true
    }

    @Test
    fun `the interview is done when nothing is left to ask`() {
        val script =
            mapOf("S1" to listOf("employed"), "S2" to "yes", "S3" to "no", "E1" to "1") + noReliefs
        val answers = LinkedHashMap<String, Any?>()
        walk(script).forEach { answers[it] = script[it] }
        val step = interview.next(answers)
        step.done shouldBe true
        step.question shouldBe null
        step.progress.answered shouldBe step.progress.total
        step.blocks.all { it.state == "done" } shouldBe true
    }

    @Test
    fun `answers are validated against the question`() {
        interview.validate("S2", "yes") shouldBe Validation.Ok
        code("S2", "maybe") shouldBe "not_an_option"
        code("S2", null) shouldBe "required"
        code("NOPE", "x") shouldBe "unknown_question"

        interview.validate("S1", listOf("employed", "rent")) shouldBe Validation.Ok
        code("S1", emptyList<String>()) shouldBe "required"
        code("S1", listOf("employed", "employed")) shouldBe "duplicate_option"
        code("S1", listOf("employed", "pirate")) shouldBe "not_an_option"
        code("S1", "employed") shouldBe "not_a_list"
        // "None of these" cannot be combined with anything else
        code("S1", listOf("none", "employed")) shouldBe "exclusive_option"
        interview.validate("S1", listOf("none")) shouldBe Validation.Ok

        interview.validate("F5", "1234.56") shouldBe Validation.Ok
        code("F5", "1234.567") shouldBe "too_many_decimals"
        code("F5", "-5") shouldBe "not_a_number"
        code("F5", "12,50") shouldBe "not_a_number"
        code("F5", 12.5) shouldBe "not_a_number" // binary floating point is refused
        code("F5", "99999999999") shouldBe "too_large"

        interview.validate("F7", 12) shouldBe Validation.Ok
        code("F7", 0) shouldBe "too_small"
        code("F7", 13) shouldBe "too_large"
        code("F7", "1.5") shouldBe "not_a_whole_number"

        interview.validate("R5A", 50) shouldBe Validation.Ok
        code("R5A", 100) shouldBe "too_large"

        interview.validate("A2", "DE") shouldBe Validation.Ok
        code("A2", "Germany") shouldBe "not_a_country"
    }

    @Test
    fun `an invalid stored answer counts as unanswered`() {
        val step = interview.next(mapOf("S1" to listOf("employed"), "S2" to "sometimes"))
        step.question!!.key shouldBe "S2"
    }

    @Test
    fun `conditions evaluate as documented`() {
        holds("""{"eq":["A","x"]}""", mapOf("A" to "x")) shouldBe true
        holds("""{"eq":["A","x"]}""", emptyMap()) shouldBe false
        holds("""{"in":["A",["x","y"]]}""", mapOf("A" to "y")) shouldBe true
        holds("""{"includes":["A","x"]}""", mapOf("A" to listOf("w", "x"))) shouldBe true
        // a single stored option (a question that was single choice before, F1 until 2026.0.10) counts as a list of one
        holds("""{"includes":["A","x"]}""", mapOf("A" to "x")) shouldBe true
        holds("""{"includes":["A","x"]}""", mapOf("A" to "y")) shouldBe false
        holds("""{"answered":"A"}""", mapOf("A" to "anything")) shouldBe true
        holds("""{"not":{"answered":"A"}}""", emptyMap()) shouldBe true
        holds("""{"all":[{"eq":["A","x"]},{"eq":["B","y"]}]}""", mapOf("A" to "x", "B" to "y")) shouldBe true
        holds("""{"any":[{"eq":["A","x"]},{"eq":["B","y"]}]}""", mapOf("B" to "y")) shouldBe true
        Conditions.referencedKeys(json.readTree("""{"any":[{"eq":["A","x"]},{"not":{"includes":["B","y"]}}]}""")) shouldBe setOf("A", "B")
    }

    @Test
    fun `open text and date answers are validated`() {
        interview.validate("P7", "a painting") shouldBe Validation.Ok
        code("P7", "   ") shouldBe "required"
        code("P7", "x".repeat(301)) shouldBe "too_long"
        code("P7", "bad\u0000value") shouldBe "invalid_characters"
        code("P7", 42) shouldBe "not_text"

        interview.validate("P4", "2021-06-30") shouldBe Validation.Ok
        code("P4", "2021-02-30") shouldBe "not_a_date"
        code("P4", "30.06.2021") shouldBe "not_a_date"
        code("P4", "1850-01-01") shouldBe "out_of_range"
    }

    @Test
    fun `every step carries the question schema version`() {
        interview.next(emptyMap()).schemaVersion shouldBe QUESTION_SCHEMA_VERSION
    }

    @Test
    fun `the same answers always give the same step`() {
        val answers = mapOf<String, Any?>("S1" to listOf("freelance", "rent"), "S2" to "yes")
        interview.next(answers) shouldBe interview.next(answers)
        interview.next(answers).packVersion shouldNotBe ""
    }

    private val rentOnly = mapOf<String, Any?>("S1" to listOf("rent"), "S2" to "yes", "S3" to "no")

    @Test
    fun `previous is null on the first question`() {
        val step = interview.next(emptyMap())
        step.question?.key shouldBe "S1"
        step.previous shouldBe null
    }

    @Test
    fun `previous skips follow-ups that do not apply`() {
        val step = interview.next(rentOnly)
        // employment and freelance questions do not apply to a rent-only situation
        step.question?.key shouldNotBe null
        step.question?.key?.startsWith("E") shouldBe false
        // the children question is asked in reliefs, after the rent questions
        step.previous shouldBe "S2"
    }

    @Test
    fun `at returns an answered earlier question and previous is relative to it`() {
        val step = interview.next(rentOnly, at = "S2")
        step.question?.key shouldBe "S2"
        step.previous shouldBe "S1"
        step.done shouldBe false
        step.progress shouldBe interview.next(rentOnly).progress
    }

    @Test
    fun `at with a non-applicable or unknown key is ignored`() {
        val plain = interview.next(rentOnly)
        interview.next(rentOnly, at = "E1") shouldBe plain
        interview.next(rentOnly, at = "nope") shouldBe plain
    }

    @Test
    fun `at with a question that is not reachable yet is ignored`() {
        val plain = interview.next(emptyMap())
        plain.question?.key shouldBe "S1"
        interview.next(emptyMap(), at = "S2") shouldBe plain
    }

    @Test
    fun `guide lines are optional and bilingual, the first question and every block have one`() {
        val s1 = pack.question("S1")!!.guide!!
        s1.byLanguage.getValue("bg").isNotBlank() shouldBe true
        s1.byLanguage.getValue("en").isNotBlank() shouldBe true
        pack.question("S2")!!.guide shouldBe null
        pack.blocks.forEach { (it.guide != null) shouldBe true }
    }

    @Test
    fun `the guide reaches the client in the question and in the block states`() {
        val first = json.valueToTree<com.fasterxml.jackson.databind.JsonNode>(interview.next(emptyMap()))
        first["question"]["guide"]["bg"].asText().isNotBlank() shouldBe true
        first["blocks"][0]["guide"]["en"].asText().isNotBlank() shouldBe true
        val second = json.valueToTree<com.fasterxml.jackson.databind.JsonNode>(interview.next(rentOnly, at = "S2"))
        second["question"].has("guide") shouldBe false
    }

    @Test
    fun `blockStart is true only on the first question of a block`() {
        interview.next(emptyMap()).blockStart shouldBe true
        interview.next(mapOf("S1" to listOf("rent"))).question?.key shouldBe "S2"
        interview.next(mapOf("S1" to listOf("rent"))).blockStart shouldBe false
        interview.next(rentOnly, at = "S1").blockStart shouldBe true
    }

    @Test
    fun `walking back with at equal to previous reaches the first question and stops`() {
        var step = interview.next(rentOnly)
        val seen = mutableListOf<String>()
        while (step.previous != null) {
            step = interview.next(rentOnly, at = step.previous)
            seen += step.question!!.key
            check(seen.size < 50)
        }
        seen shouldContainExactly listOf("S2", "S1")
        step.question?.key shouldBe "S1"
    }

    @Test
    fun `when done previous is the last applicable answered question`() {
        val answers = LinkedHashMap<String, Any?>()
        var last: String? = null
        while (true) {
            val step = interview.next(answers)
            val q = step.question
            if (q == null) {
                step.done shouldBe true
                step.previous shouldBe last
                break
            }
            last = q.key
            answers[q.key] = noReliefsAnswer(q)
        }
    }

    private fun noReliefsAnswer(q: Question): Any =
        when (q.type) {
            QuestionType.SINGLE -> q.options.first().value
            QuestionType.MULTI -> listOf(q.options.first { !it.exclusive }.value)
            QuestionType.MONEY, QuestionType.NUMBER, QuestionType.PERCENT -> "0"
            QuestionType.COUNTRY -> "DE"
            QuestionType.TEXT -> "x"
            QuestionType.DATE -> "2021-06-30"
        }
}
