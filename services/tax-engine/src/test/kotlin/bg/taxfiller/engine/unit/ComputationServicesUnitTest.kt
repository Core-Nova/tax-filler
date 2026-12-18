package bg.taxfiller.engine.unit

import bg.taxfiller.engine.model.CaseInput
import bg.taxfiller.engine.model.CaseItem
import bg.taxfiller.engine.model.EstimateInput
import bg.taxfiller.engine.model.MissingKind
import bg.taxfiller.engine.model.Severity
import bg.taxfiller.engine.rules.Adapters
import bg.taxfiller.engine.rules.DocumentRule
import bg.taxfiller.engine.rules.DocumentRules
import bg.taxfiller.engine.rules.Interview
import bg.taxfiller.engine.rules.PackCalculator
import bg.taxfiller.engine.rules.RulePacks
import bg.taxfiller.engine.service.ComputationService
import bg.taxfiller.engine.service.EstimateService
import bg.taxfiller.jurisdiction.CalculationInput
import bg.taxfiller.jurisdiction.CalculationResult
import bg.taxfiller.jurisdiction.CaseDocumentItem
import bg.taxfiller.jurisdiction.ComputationIssue
import bg.taxfiller.jurisdiction.EstimateRequest
import bg.taxfiller.jurisdiction.IssueSeverity
import bg.taxfiller.jurisdiction.JurisdictionPack
import bg.taxfiller.jurisdiction.LocalText
import bg.taxfiller.jurisdiction.PackParameter
import bg.taxfiller.jurisdiction.TaxCalculator
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.web.ProblemException
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import org.mockito.Mockito.mock
import org.mockito.Mockito.never
import org.mockito.Mockito.verify
import org.mockito.Mockito.`when`
import org.springframework.http.HttpStatus
import java.math.BigDecimal

/** Compute, validate and missing, with the adapter, its calculator and the rule packs stood in for. */
class ComputationServiceUnitTest {
    private val adapters = mock(Adapters::class.java)
    private val packs = mock(RulePacks::class.java)
    private val calculator = mock(TaxCalculator::class.java)
    private val jurisdictionPack = mock(JurisdictionPack::class.java)
    private val key = UnitFixtures.key2031
    private val service = ComputationService(adapters, packs)

    init {
        `when`(adapters.calculator(key)).thenReturn(PackCalculator(calculator, jurisdictionPack))
        `when`(packs.interview(key)).thenReturn(Interview(UnitFixtures.pack()))
    }

    private fun calculates(
        input: CalculationInput,
        result: CalculationResult,
    ) = `when`(calculator.calculate(jurisdictionPack, input)).thenReturn(result)

    private val empty = CalculationResult(UnitFixtures.computation("0.00", "0.00"), emptyList())

    @Test
    fun `the calculator gets only the answers that still apply, and the items in neutral form`() {
        val item = CaseItem("i1", "wage_slip", "scan", mapOf("gross" to "100.00"))
        val expected =
            CalculationInput(
                "2031.0.1",
                mapOf("A1" to "no"),
                listOf(CaseDocumentItem("i1", "wage_slip", "scan", mapOf("gross" to "100.00"))),
                mapOf(
                    "d" to "v",
                ),
            )
        calculates(expected, empty)
        // A2 hangs on A1 = yes: it is retired by the answer "no" and never reaches the calculator
        val input = CaseInput("2031.0.1", mapOf("A1" to "no", "A2" to "10.00", "GHOST" to "x"), listOf(item), mapOf("d" to "v"))
        service.compute(key, input) shouldBe empty.computation
    }

    @Test
    fun `a jurisdiction no adapter serves is not found and nothing is computed`() {
        val other = UnitFixtures.key2032
        `when`(adapters.calculator(other)).thenThrow(NotFoundException("year_not_supported"))
        shouldThrow<NotFoundException> { service.compute(other, CaseInput()) }.code shouldBe "year_not_supported"
        verify(calculator, never()).calculate(jurisdictionPack, CalculationInput())
    }

    @Test
    fun `validate returns the issues in the response shape with both texts and the pack currency`() {
        val issue =
            ComputationIssue(
                IssueSeverity.WARNING,
                "income_without_document",
                listOf("A2"),
                LocalText(mapOf("bg" to "Липсва документ", "en" to "A document is missing")),
            )
        calculates(
            CalculationInput("2031.0.1", emptyMap()),
            CalculationResult(UnitFixtures.computation("0.00", "0.00", issues = listOf(issue)), emptyList()),
        )
        val r = service.validate(key, CaseInput("2031.0.1"))
        r.currency shouldBe "EUR"
        r.issues.single().severity shouldBe Severity.WARNING
        r.issues.single().code shouldBe "income_without_document"
        r.issues.single().refs shouldBe listOf("A2")
        r.issues.single().text shouldBe lt("Липсва документ", "A document is missing")
    }

    @Test
    fun `missing lists unanswered questions first, then documents, then the details the adapter found`() {
        val detail =
            bg.taxfiller.jurisdiction.MissingItem(
                bg.taxfiller.jurisdiction.MissingKind.DETAIL,
                "iban",
                LocalText(mapOf("bg" to "Липсва IBAN", "en" to "IBAN is missing")),
                listOf("detail:iban"),
            )
        calculates(
            CalculationInput(null, mapOf("A1" to "yes")),
            CalculationResult(UnitFixtures.computation("0.00", "0.00"), listOf(detail)),
        )
        `when`(
            packs.documents(key),
        ).thenReturn(
            documents(
                DocumentRule("wage_slip", lt("Бележка", "Slip"), lt("п", "h"), required = UnitFixtures.tree("""{"eq":["A1","yes"]}""")),
            ),
        )

        val missing = service.missing(key, CaseInput(answers = mapOf("A1" to "yes"))).missing

        missing.map { it.kind } shouldContainExactly
            listOf(
                MissingKind.QUESTION,
                MissingKind.QUESTION,
                MissingKind.QUESTION,
                MissingKind.QUESTION,
                MissingKind.DOCUMENT,
                MissingKind.DETAIL,
            )
        missing.take(4).map { it.key } shouldContainExactly listOf("A2", "A3", "A4", "A5")
        missing.first().refs shouldBe listOf("answer:A2")
        missing.first().reason shouldBe lt("Няма отговор на въпроса: Колко?", "No answer to the question: How much?")
        missing[4].key shouldBe "wage_slip"
        missing[4].refs shouldBe listOf("answer:A1")
        missing[5].key shouldBe "iban"
    }

    @Test
    fun `a document stops being missing once enough items of its type or of a type that stands in for it are present`() {
        val rule =
            DocumentRule(
                "wage_slip",
                lt("Бележка", "Slip"),
                lt("п", "h"),
                required = UnitFixtures.tree("""{"eq":["A1","no"]}"""),
                count = UnitFixtures.tree("2"),
                satisfiedBy = listOf("annual_cert"),
            )
        `when`(packs.documents(key)).thenReturn(documents(rule, extra = "annual_cert"))

        missingDocs() shouldContainExactly listOf("wage_slip")
        missingDocs("wage_slip") shouldContainExactly listOf("wage_slip")
        missingDocs("wage_slip", "wage_slip").shouldBeEmpty()
        missingDocs("annual_cert", "annual_cert").shouldBeEmpty()
        missingDocs("other", "other") shouldContainExactly listOf("wage_slip")
    }

    private fun missingDocs(vararg types: String): List<String> {
        val items = types.mapIndexed { i, t -> CaseItem("i$i", t) }
        calculates(CalculationInput(null, mapOf("A1" to "no"), items.map { CaseDocumentItem(it.id, it.docType) }), empty)
        return service
            .missing(key, CaseInput(answers = mapOf("A1" to "no"), items = items))
            .missing
            .filter { it.kind == MissingKind.DOCUMENT }
            .map { it.key }
    }

    private fun documents(
        rule: DocumentRule,
        extra: String? = null,
    ): DocumentRules {
        val field =
            bg.taxfiller.engine.rules
                .DocumentField("f", lt("Поле", "Field"), "text")
        val extraRule = extra?.let { DocumentRule(it, lt("Удостоверение", "Cert"), lt("п", "h")) }
        val rules = listOfNotNull(rule, extraRule)
        return DocumentRules(rules, rules.associate { it.docType to listOf(field) })
    }
}

/** The anonymous estimate: input checks, the band around the result, nothing echoed. */
class EstimateServiceUnitTest {
    private val adapters = mock(Adapters::class.java)
    private val packs = mock(RulePacks::class.java)
    private val computations = mock(ComputationService::class.java)
    private val calculator = mock(TaxCalculator::class.java)
    private val jurisdictionPack = mock(JurisdictionPack::class.java)
    private val key = UnitFixtures.key2031
    private val service = EstimateService(adapters, computations, packs)
    private val synthetic = CalculationInput(answers = mapOf("synthetic" to "case"))

    init {
        `when`(packs.key("BG", 2031)).thenReturn(key)
        `when`(adapters.calculator(key)).thenReturn(PackCalculator(calculator, jurisdictionPack))
    }

    private fun estimating(
        request: EstimateRequest,
        taxDue: String = "200.00",
        balance: String = "50.00",
        verify: List<String> = emptyList(),
        band: PackParameter? = PackParameter("estimate.band_percent", BigDecimal("10"), false),
    ) {
        `when`(calculator.estimate(jurisdictionPack, request)).thenReturn(synthetic)
        `when`(
            computations.calculate(key, synthetic),
        ).thenReturn(CalculationResult(UnitFixtures.computation(taxDue, balance, verify), emptyList()))
        `when`(calculator.parameter(jurisdictionPack, "estimate.band_percent", null)).thenReturn(band)
    }

    @Test
    fun `the result is the balance and the band is a percent of the tax due on each side`() {
        estimating(EstimateRequest(amounts = mapOf("rentGross" to BigDecimal("1200.50"))))
        val r = service.estimate(EstimateInput(taxYear = 2031, country = "BG", rentGross = "1200.50"))
        r.currency shouldBe "EUR"
        r.result shouldBe BigDecimal("50.00")
        r.low shouldBe BigDecimal("30.00")
        r.high shouldBe BigDecimal("70.00")
    }

    @Test
    fun `a refund is a negative result and the band still widens both ways`() {
        estimating(EstimateRequest(), taxDue = "80.00", balance = "-120.00")
        val r = service.estimate(EstimateInput(taxYear = 2031))
        r.result shouldBe BigDecimal("-120.00")
        r.low shouldBe BigDecimal("-128.00")
        r.high shouldBe BigDecimal("-112.00")
    }

    @Test
    fun `band amounts are rounded half up to two places`() {
        estimating(EstimateRequest(), taxDue = "0.05", balance = "10.00")
        val r = service.estimate(EstimateInput(taxYear = 2031))
        // 10 percent of 0.05 is 0.005: 9.995 and 10.005 each round half up on their own
        r.low shouldBe BigDecimal("10.00")
        r.high shouldBe BigDecimal("10.01")
    }

    @Test
    fun `only the numbers that were given reach the calculator, children as a count`() {
        val request =
            EstimateRequest(
                amounts = mapOf("employmentTaxable" to BigDecimal("2400.00"), "otherReliefs" to BigDecimal("50")),
                counts = mapOf("children" to 2),
            )
        estimating(request)
        service.estimate(EstimateInput(taxYear = 2031, employmentTaxable = "2400.00", otherReliefs = "50", children = 2))
        verify(calculator).estimate(jurisdictionPack, request)
    }

    @Test
    fun `a provisional band is listed with the verify keys of the computation, without duplicates and sorted`() {
        estimating(
            EstimateRequest(),
            verify = listOf("rent.expense_percent", "estimate.band_percent"),
            band = PackParameter("estimate.band_percent", BigDecimal("10"), true),
        )
        service.estimate(EstimateInput(taxYear = 2031)).verify shouldContainExactly listOf("estimate.band_percent", "rent.expense_percent")
    }

    @Test
    fun `a call without a tax year is refused with 400 tax_year_required`() {
        val e = shouldThrow<ProblemException> { service.estimate(EstimateInput()) }
        e.status shouldBe HttpStatus.BAD_REQUEST
        e.code shouldBe "tax_year_required"
    }

    @Test
    fun `an amount that is negative, has three decimals or is not a number is refused naming the field and never the value`() {
        listOf("-5", "12.345", "abc", "1e3", "", " 5", "1234567890").forEach { bad ->
            val e = shouldThrow<ProblemException> { service.estimate(EstimateInput(taxYear = 2031, rentGross = bad)) }
            e.status shouldBe HttpStatus.BAD_REQUEST
            e.code shouldBe "invalid_amount"
            e.detail shouldBe "rentGross"
            if (bad.isNotBlank()) e.message.orEmpty() shouldNotContain bad
        }
        shouldThrow<ProblemException> { service.estimate(EstimateInput(taxYear = 2031, otherReliefs = "7.1.2")) }.detail shouldBe
            "otherReliefs"
    }

    @Test
    fun `valid amounts have up to nine whole digits and up to two decimals`() {
        estimating(EstimateRequest(amounts = mapOf("freelanceGross" to BigDecimal("123456789.5"))))
        service.estimate(EstimateInput(taxYear = 2031, freelanceGross = "123456789.5")).currency shouldBe "EUR"
    }

    @Test
    fun `the number of children is between zero and twenty`() {
        shouldThrow<ProblemException> { service.estimate(EstimateInput(taxYear = 2031, children = -1)) }.detail shouldBe "children"
        shouldThrow<ProblemException> { service.estimate(EstimateInput(taxYear = 2031, children = 21)) }.detail shouldBe "children"
        estimating(EstimateRequest(counts = mapOf("children" to 20)))
        service.estimate(EstimateInput(taxYear = 2031, children = 20)).currency shouldBe "EUR"
    }

    @Test
    fun `a pack without the band parameter is an error, not a guess`() {
        estimating(EstimateRequest(), band = null)
        shouldThrow<IllegalStateException> { service.estimate(EstimateInput(taxYear = 2031)) }.message shouldContain "estimate.band_percent"
    }

    @Test
    fun `a band with no value yet is an error, not zero`() {
        estimating(EstimateRequest(), band = PackParameter("estimate.band_percent", null, true))
        shouldThrow<IllegalStateException> { service.estimate(EstimateInput(taxYear = 2031)) }.message shouldContain "has no value"
    }
}
