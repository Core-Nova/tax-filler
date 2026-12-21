package bg.taxfiller.engine.unit

import bg.taxfiller.engine.dto.EstimateResponse
import bg.taxfiller.engine.mapper.NeutralMapper
import bg.taxfiller.engine.model.Amounts
import bg.taxfiller.engine.model.MissingKind
import bg.taxfiller.engine.model.Severity
import bg.taxfiller.engine.rules.Block
import bg.taxfiller.engine.rules.DocumentField
import bg.taxfiller.engine.rules.DocumentOption
import bg.taxfiller.engine.rules.DocumentRule
import bg.taxfiller.engine.rules.DocumentRules
import bg.taxfiller.engine.rules.Interview
import bg.taxfiller.engine.rules.Option
import bg.taxfiller.engine.rules.PackPaths
import bg.taxfiller.engine.rules.Question
import bg.taxfiller.engine.rules.QuestionType
import bg.taxfiller.engine.rules.Validation
import bg.taxfiller.engine.rules.dir
import bg.taxfiller.engine.rules.file
import bg.taxfiller.jurisdiction.ComputationIssue
import bg.taxfiller.jurisdiction.IssueSeverity
import bg.taxfiller.jurisdiction.JurisdictionKey
import bg.taxfiller.jurisdiction.LocalText
import bg.taxfiller.jurisdiction.MissingItem
import com.fasterxml.jackson.databind.ObjectMapper
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.nulls.shouldBeNull
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import org.junit.jupiter.api.Test
import java.math.BigDecimal

/** The engine's own money: two places, half up, a decimal string on the wire. */
class AmountsUnitTest {
    @Test
    fun `an amount is rounded half up to two places, away from zero for a negative one`() {
        Amounts.round(BigDecimal("0.005")) shouldBe BigDecimal("0.01")
        Amounts.round(BigDecimal("2.675")) shouldBe BigDecimal("2.68")
        Amounts.round(BigDecimal("2.674")) shouldBe BigDecimal("2.67")
        Amounts.round(BigDecimal("-0.005")) shouldBe BigDecimal("-0.01")
        Amounts.round(BigDecimal("7")) shouldBe BigDecimal("7.00")
    }

    @Test
    fun `a percent of a base keeps full scale and is not rounded`() {
        Amounts.percentOf(BigDecimal("200.00"), BigDecimal("10")) shouldBe BigDecimal("20.00")
        Amounts.percentOf(BigDecimal("0.05"), BigDecimal("10")).compareTo(BigDecimal("0.005")) shouldBe 0
        Amounts.percentOf(BigDecimal("333.33"), BigDecimal("12.5")).compareTo(BigDecimal("41.66625")) shouldBe 0
        Amounts.percentOf(BigDecimal.ZERO, BigDecimal("50")).signum() shouldBe 0
    }

    @Test
    fun `money travels as a string with two decimals, never as a number`() {
        val body =
            ObjectMapper().writeValueAsString(
                EstimateResponse("EUR", BigDecimal("12.5"), BigDecimal("0.005"), BigDecimal("-3"), listOf("k")),
            )
        body shouldContain "\"result\":\"12.50\""
        body shouldContain "\"low\":\"0.01\""
        body shouldContain "\"high\":\"-3.00\""
    }
}

/** The results of an adapter in the engine's response shapes. */
class NeutralMapperUnitTest {
    private val both = LocalText(mapOf("bg" to "Текст", "en" to "Text"))

    @Test
    fun `a text passes as it is, in the languages of the pack`() {
        val three = LocalText(mapOf("bg" to "Текст", "en" to "Text", "de" to "Text"))
        NeutralMapper.issue(ComputationIssue(IssueSeverity.ERROR, "c", emptyList(), three)).text shouldBe three
        NeutralMapper.missing(MissingItem(bg.taxfiller.jurisdiction.MissingKind.DETAIL, "k", three, emptyList())).reason shouldBe three
    }

    @Test
    fun `an issue keeps its severity, code and refs`() {
        val error = NeutralMapper.issue(ComputationIssue(IssueSeverity.ERROR, "c1", listOf("A1", "item:2"), both))
        error.severity shouldBe Severity.ERROR
        error.code shouldBe "c1"
        error.refs shouldBe listOf("A1", "item:2")
        NeutralMapper.issue(ComputationIssue(IssueSeverity.WARNING, "c2", emptyList(), both)).severity shouldBe Severity.WARNING
    }

    @Test
    fun `a missing item keeps its kind, key, reason and refs`() {
        val item = MissingItem(bg.taxfiller.jurisdiction.MissingKind.DOCUMENT, "wage_slip", both, listOf("answer:A1"))
        val m = NeutralMapper.missing(item)
        m.kind shouldBe MissingKind.DOCUMENT
        m.key shouldBe "wage_slip"
        m.reason shouldBe lt("Текст", "Text")
        m.refs shouldBe listOf("answer:A1")
    }
}

/** Where a pack lives on the class path. */
class PackPathsUnitTest {
    @Test
    fun `the default country is Bulgaria and a year alone means it`() {
        PackPaths.DEFAULT_COUNTRY shouldBe "BG"
        PackPaths.of(2026) shouldBe JurisdictionKey.of("BG", 2026)
    }

    @Test
    fun `the folder and a file of a pack are built from the key`() {
        val key = JurisdictionKey.of("xt", 2027)
        key.dir shouldBe "rulepacks/XT/2027"
        key.file("questions.yaml") shouldBe "/rulepacks/XT/2027/questions.yaml"
    }

    @Test
    fun `a resource url names its pack, inside a jar too, and a url outside a pack names none`() {
        PackPaths.fromUrl("file:/app/classes/rulepacks/BG/2026/questions.yaml") shouldBe JurisdictionKey.of("BG", 2026)
        PackPaths.fromUrl("jar:file:/app/xt.jar!/rulepacks/XT/2027/pack.yaml") shouldBe JurisdictionKey.of("XT", 2027)
        PackPaths.fromUrl("file:/app/classes/rulepacks/bg/2026/questions.yaml").shouldBeNull()
        PackPaths.fromUrl("file:/app/classes/other/BG/2026/questions.yaml").shouldBeNull()
    }
}

/** What a questions file is refused for at load, built from the made-up pack with one change each. */
class RulePackChecksUnitTest {
    private val pack = UnitFixtures.pack()
    private val yesNo =
        listOf(Option("yes", lt("Да", "Yes")), Option("no", lt("Не", "No")))

    private fun question(
        key: String,
        type: QuestionType = QuestionType.TEXT,
        block: String = "b",
        options: List<Option> = emptyList(),
        whenHolds: String? = null,
    ) = Question(key, block, type, lt("Въпрос?", "Question?"), options = options, `when` = whenHolds?.let { UnitFixtures.tree(it) })

    private fun with(vararg more: Question) = pack.copy(questions = pack.questions + more)

    @Test
    fun `the made-up pack loads and answers by key`() {
        pack.question("A2")!!.type shouldBe QuestionType.MONEY
        pack.question("ZZ").shouldBeNull()
        pack.version shouldBe "2031.0.1"
    }

    @Test
    fun `two questions with one key are refused`() {
        shouldThrow<IllegalArgumentException> { with(question("A1")) }.message shouldContain "duplicate question keys"
    }

    @Test
    fun `a question in an unknown block is refused`() {
        shouldThrow<IllegalArgumentException> { with(question("B1", block = "nope")) }.message shouldContain "unknown block nope"
    }

    @Test
    fun `a choice question needs two distinct options and any other type none`() {
        shouldThrow<IllegalArgumentException> { with(question("B1", QuestionType.SINGLE, options = yesNo.take(1))) }.message shouldContain
            "at least two options"
        shouldThrow<IllegalArgumentException> {
            with(
                question("B1", QuestionType.MULTI, options = yesNo + yesNo.first()),
            )
        }.message shouldContain
            "duplicate options"
        shouldThrow<IllegalArgumentException> { with(question("B1", QuestionType.MONEY, options = yesNo)) }.message shouldContain
            "cannot have options"
    }

    @Test
    fun `a question may depend only on a question that exists and comes before it`() {
        shouldThrow<IllegalArgumentException> { with(question("B1", whenHolds = """{"eq":["GHOST","x"]}""")) }.message shouldContain
            "depends on unknown question GHOST"
        val later = question("B1", whenHolds = """{"eq":["B2","x"]}""")
        shouldThrow<IllegalArgumentException> { with(later, question("B2")) }.message shouldContain "depends on later question B2"
    }

    @Test
    fun `a pack is also refused when its blocks are missing for the questions`() {
        shouldThrow<IllegalArgumentException> { pack.copy(blocks = listOf(Block("other", lt("Друг", "Other")))) }.message shouldContain
            "unknown block b"
    }

    @Test
    fun `V35 a health mark names a known category and its none values are possible answers`() {
        val single = question("H1", QuestionType.SINGLE, options = yesNo)
        with(single.copy(dataCategory = "health", noneValues = listOf("no"))).question("H1")!!.noneValues shouldBe listOf("no")
        with(question("H2", QuestionType.MONEY).copy(dataCategory = "health", noneValues = listOf("0")))
        with(question("H3", QuestionType.TEXT).copy(dataCategory = "health"))
        shouldThrow<IllegalArgumentException> { with(single.copy(dataCategory = "genetic")) }.message shouldContain
            "unknown data category genetic"
        shouldThrow<IllegalArgumentException> { with(single.copy(noneValues = listOf("no"))) }.message shouldContain
            "noneValues go with dataCategory"
        val notAnAnswer = single.copy(dataCategory = "health", noneValues = listOf("none"))
        shouldThrow<IllegalArgumentException> { with(notAnAnswer) }.message shouldContain "none value none is not a possible answer"
        shouldThrow<IllegalArgumentException> {
            with(question("H2", QuestionType.NUMBER).copy(dataCategory = "health", noneValues = listOf("nothing")))
        }.message shouldContain "none value nothing"
    }
}

/** Answer checks of the interview on the made-up pack, the ones a carry-over or a client relies on. */
class InterviewChecksUnitTest {
    private val interview = Interview(UnitFixtures.pack())

    private fun code(
        key: String,
        value: Any?,
    ) = (interview.validate(key, value) as? Validation.Invalid)?.code

    @Test
    fun `money has at most two decimals, is not negative and is never a binary float`() {
        interview.validate("A2", "10.50") shouldBe Validation.Ok
        interview.validate("A2", 10) shouldBe Validation.Ok
        code("A2", "10.505") shouldBe "too_many_decimals"
        code("A2", "-1") shouldBe "not_a_number"
        code("A2", 10.5) shouldBe "not_a_number"
        code("A2", "1000000001") shouldBe "too_large"
    }

    @Test
    fun `a number is whole and within its own maximum`() {
        interview.validate("A3", "5") shouldBe Validation.Ok
        code("A3", "6") shouldBe "too_large"
        code("A3", "2.5") shouldBe "not_a_whole_number"
    }

    @Test
    fun `a percent runs from zero to one hundred`() {
        interview.validate("A4", "100") shouldBe Validation.Ok
        interview.validate("A4", "12.5") shouldBe Validation.Ok
        code("A4", "100.01") shouldBe "too_large"
    }

    @Test
    fun `a single choice must be one of its option values, as text`() {
        code("A1", "maybe") shouldBe "not_an_option"
        code("A1", true) shouldBe "not_an_option"
        code("A1", null) shouldBe "required"
        code("NOPE", "x") shouldBe "unknown_question"
    }

    @Test
    fun `an answer to a question that no longer applies is not effective, and a stale one is reported obsolete`() {
        interview.effective(mapOf("A1" to "no", "A2" to "10.00")) shouldBe mapOf("A1" to "no")
        interview.next(mapOf("A1" to "no", "A2" to "10.00")).obsolete shouldContainExactly listOf("A2")
        interview.unanswered(mapOf("A1" to "no")).map { it.key } shouldContainExactly listOf("A3", "A4", "A5")
        interview.unanswered(mapOf("A1" to "no", "A3" to "1", "A4" to "1", "A5" to "x")).shouldBeEmpty()
    }
}

/** Which documents a return needs, from document rules written here. */
class DocumentRulesUnitTest {
    private val questions = UnitFixtures.pack()
    private val field = DocumentField("name", lt("Име", "Name"), "text")

    private fun rule(
        type: String,
        whenHolds: String? = null,
        required: String? = null,
        count: String? = null,
        satisfiedBy: List<String> = emptyList(),
    ) = DocumentRule(
        type,
        lt("Документ $type", "Document $type"),
        lt("Помощ", "Help"),
        whenHolds?.let { UnitFixtures.tree(it) },
        required?.let { UnitFixtures.tree(it) },
        count?.let { UnitFixtures.tree(it) },
        satisfiedBy = satisfiedBy,
    )

    private fun rules(vararg list: DocumentRule) = DocumentRules(list.toList(), list.associate { it.docType to listOf(field) })

    private fun keysOf(
        rules: DocumentRules,
        answers: Map<String, Any?>,
    ) = rules.required(answers).map { it.docType }

    @Test
    fun `a document with no condition is always listed and is optional`() {
        val r = rules(rule("any")).required(emptyMap()).single()
        r.docType shouldBe "any"
        r.required shouldBe false
        r.count.shouldBeNull()
        r.because.shouldBeEmpty()
    }

    @Test
    fun `a when condition lists the document and a required condition makes it required, each with its reasons`() {
        val rules = rules(rule("slip", whenHolds = """{"eq":["A1","yes"]}""", required = """{"answered":"A2"}"""))
        keysOf(rules, mapOf("A1" to "no")).shouldBeEmpty()
        val listed = rules.required(mapOf("A1" to "yes")).single()
        listed.required shouldBe false
        listed.because shouldContainExactly listOf("A1", "A2")
        rules.required(mapOf("A1" to "yes", "A2" to "5")).single().required shouldBe true
    }

    @Test
    fun `a document with only a required condition is listed only when that holds`() {
        val rules = rules(rule("cert", required = """{"eq":["A1","yes"]}"""))
        keysOf(rules, mapOf("A1" to "no")).shouldBeEmpty()
        rules.required(mapOf("A1" to "yes")).single().required shouldBe true
    }

    @Test
    fun `a retired document is never listed, and satisfiedBy is null when empty`() {
        val rules = rules(rule("old").copy(retired = true), rule("a"), rule("b", satisfiedBy = listOf("a")))
        keysOf(rules, emptyMap()) shouldContainExactly listOf("a", "b")
        rules.required(emptyMap()).map { it.satisfiedBy } shouldContainExactly listOf(null, listOf("a"))
    }

    @Test
    fun `a count is a number, or taken from an answer through a map with a default`() {
        val fixed = rules(rule("a", count = "2")).required(emptyMap()).single()
        fixed.count shouldBe 2
        val byAnswer =
            rules(rule("b", count = """{"from":"A1","map":{"yes":3},"default":1}"""))
        byAnswer.required(mapOf("A1" to "yes")).single().count shouldBe 3
        byAnswer.required(mapOf("A1" to "no")).single().count shouldBe 1
        byAnswer.required(emptyMap()).single().count shouldBe 1
    }

    @Test
    fun `fields are served per type and an unknown type has none`() {
        val rules = rules(rule("a"))
        rules.fieldsOf("a")!!.fields shouldContainExactly listOf(field)
        rules.fieldsOf("a")!!.scanned shouldBe false
        rules.fieldsOf("zz").shouldBeNull()
    }

    @Test
    fun `a rule file that is consistent passes its checks`() {
        rules(
            rule("a", whenHolds = """{"eq":["A1","yes"]}""", count = """{"from":"A3","map":{}}"""),
            rule("b", satisfiedBy = listOf("a")).copy(labelField = "name"),
        ).validate(questions)
    }

    private fun refused(
        rules: DocumentRules,
        expected: String,
    ) = shouldThrow<IllegalArgumentException> { rules.validate(questions) }.message shouldContain expected

    @Test
    fun `two documents of one type, or fields that do not match the documents, are refused`() {
        refused(DocumentRules(listOf(rule("a"), rule("a")), mapOf("a" to listOf(field))), "duplicate document types")
        refused(DocumentRules(listOf(rule("a")), emptyMap()), "fields and documents differ")
    }

    @Test
    fun `a condition on an unknown question, or a count from one, is refused`() {
        refused(rules(rule("a", whenHolds = """{"eq":["GHOST","x"]}""")), "depends on unknown question GHOST")
        refused(rules(rule("a", count = """{"from":"GHOST"}""")), "counts from unknown question GHOST")
        refused(rules(rule("a", count = "\"two\"")), "count is a number or")
    }

    @Test
    fun `a retired type has no conditions and a stand-in must exist, differ and not be retired`() {
        refused(rules(rule("a", required = """{"answered":"A1"}""").copy(retired = true)), "is retired")
        refused(rules(rule("a", satisfiedBy = listOf("ghost"))), "unknown or retired type ghost")
        refused(rules(rule("a", satisfiedBy = listOf("a"))), "unknown or retired type a")
        refused(rules(rule("a", satisfiedBy = listOf("b")), rule("b").copy(retired = true)), "unknown or retired type b")
    }

    @Test
    fun `a label field must be a text field of the type`() {
        refused(rules(rule("a").copy(labelField = "missing")), "labelField missing must be a text field")
    }

    @Test
    fun `titles, field types, choice options and duplicate field keys are checked`() {
        refused(DocumentRules(listOf(rule("a")), mapOf("a" to emptyList())), "has no fields")
        refused(DocumentRules(listOf(rule("a")), mapOf("a" to listOf(field, field))), "duplicate field keys")
        refused(DocumentRules(listOf(rule("a")), mapOf("a" to listOf(field.copy(type = "colour")))), "unknown type colour")
        refused(DocumentRules(listOf(rule("a")), mapOf("a" to listOf(field.copy(type = "choice")))), "a choice field needs them")
        refused(
            DocumentRules(listOf(rule("a")), mapOf("a" to listOf(field.copy(options = listOf(DocumentOption("x", lt("а", "a"))))))),
            "options belong to choice fields only",
        )
        val twice = listOf(DocumentOption("x", lt("а", "a")), DocumentOption("x", lt("б", "b")))
        refused(
            DocumentRules(listOf(rule("a")), mapOf("a" to listOf(field.copy(type = "choice", options = twice)))),
            "needs distinct options",
        )
    }
}
