package bg.taxfiller.jurisdictions.bg.y2026

import bg.taxfiller.jurisdiction.CalculationInput
import bg.taxfiller.jurisdiction.CaseDocumentItem
import bg.taxfiller.jurisdiction.JurisdictionPack
import bg.taxfiller.jurisdictions.bg.PackFacts
import bg.taxfiller.jurisdictions.bg.ParameterSet
import bg.taxfiller.jurisdictions.bg.TestPacks
import bg.taxfiller.jurisdictions.bg.form.FormModel
import bg.taxfiller.jurisdictions.bg.model.Computation
import bg.taxfiller.jurisdictions.bg.model.Issue

/**
 * Synthetic cases for the 2026 calculator tests: no names, no identifiers, round invented amounts. Answers are taken as
 * given: tax-engine's interview runner keeps only the answers that still apply before it calls the adapter, and its
 * golden cases (GoldenCasesTest there) run that whole path.
 */
object Cases {
    val pack: JurisdictionPack = TestPacks.bg2026
    val calculator: Calculator2026 = Bg2026Calculator().calculatorOf(pack)
    val parameters: ParameterSet = calculator.parameters
    val messages: Messages2026 = Messages2026.parse(TestPacks.file(Messages2026.FILE))
    val form: FormModel = FormModel.load(TestPacks.file(FormModel.FILE), pack.header.key.taxYear)
    val facts: PackFacts = PackFacts.of(pack)

    fun calculate(input: CalculationInput): Calculation = calculator.calculate(input)

    fun compute(input: CalculationInput): Computation = calculate(input).computation

    /** Answers of a resident with no children, no public debts and no reliefs; [extra] overrides or adds. */
    fun answers(
        s1: List<String>,
        vararg extra: Pair<String, Any?>,
    ): Map<String, Any?> {
        val base =
            mutableMapOf<String, Any?>(
                "S1" to s1,
                "S2" to "yes",
                "S3" to "no",
                "S4" to "no",
                "L3" to "no",
                "L4" to "no",
                "L5" to "no",
                "L6" to "no",
                "L7" to "no",
                "L8" to "no",
                "L9" to "no",
                "L10" to "no",
            )
        base.putAll(extra)
        return base
    }

    fun employer(
        id: String,
        taxable: String,
        withheld: String,
        vararg more: Pair<String, String>,
    ) = CaseDocumentItem(id, "sb_45_1", "TYPED", mapOf("taxable_income" to taxable, "tax_total" to withheld) + more)

    /** A certificate under чл. 45, ал. 5 (образец № 3) with the given column fields (income_301, tax_306_307, code_306_307...). */
    fun annual(
        id: String,
        vararg fields: Pair<String, String>,
    ) = CaseDocumentItem(id, "sb_45_5", "TYPED", mapOf("payer_eik" to "000000000", "tax_year" to "2026") + fields)

    /** A payment slip (образец № 3а): row 1 and row 2 as amounts, plus [more]. */
    fun slip(
        id: String,
        gross: String,
        expenses: String,
        vararg more: Pair<String, String>,
    ) = CaseDocumentItem(id, "smetka_izplateni_sumi", "TYPED", mapOf("gross_amount" to gross, "statutory_expenses" to expenses) + more)

    /** A certificate of the retired type sb_45_4, as confirmed before sb_45_5 existed. */
    fun certificate(
        id: String,
        gross: String,
        withheld: String,
        vararg more: Pair<String, String>,
    ) = CaseDocumentItem(id, "sb_45_4", "TYPED", mapOf("gross_total" to gross, "tax_withheld" to withheld) + more)

    fun input(
        answers: Map<String, Any?>,
        items: List<CaseDocumentItem> = emptyList(),
        details: Map<String, String?> = emptyMap(),
    ) = CalculationInput(answers = answers, items = items, details = details)

    /** An employee with one employer and the given answers on top of the defaults. */
    fun employee(
        taxable: String,
        withheld: String,
        extra: Map<String, Any?> = emptyMap(),
        details: Map<String, String?> = emptyMap(),
    ): CalculationInput =
        input(
            answers(listOf("employed"), "E1" to "1", *extra.toList().toTypedArray()),
            listOf(employer("e1", taxable, withheld)),
            details,
        )

    fun Computation.codes(): List<String> = issues.map { it.code }

    fun Computation.issue(code: String): Issue? = issues.firstOrNull { it.code == code }
}
