package bg.taxfiller.engine.rules.y2026

import bg.taxfiller.engine.Interview
import bg.taxfiller.engine.PackKey
import bg.taxfiller.engine.RulePack
import bg.taxfiller.engine.model.CaseInput
import bg.taxfiller.engine.model.CaseItem
import bg.taxfiller.engine.model.Computation
import bg.taxfiller.engine.model.Issue
import bg.taxfiller.engine.rules.Calculation
import bg.taxfiller.engine.rules.ParameterSet

/** Synthetic cases for the 2026 calculator tests: no names, no identifiers, round invented amounts. */
object Cases {
    val pack: RulePack = RulePack.load(PackKey.of(2026))
    val parameters: ParameterSet = ParameterSet.load(PackKey.of(2026))
    val calculator = Calculator2026(parameters, pack)
    private val interview = Interview(pack)

    /** Runs a case the way the service does: only the answers that still apply count. */
    fun calculate(input: CaseInput): Calculation = calculator.calculate(input.copy(answers = interview.effective(input.answers)))

    fun compute(input: CaseInput): Computation = calculate(input).computation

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
    ) = CaseItem(id, "sb_45_1", "TYPED", mapOf("taxable_income" to taxable, "tax_total" to withheld) + more)

    /** A certificate under чл. 45, ал. 5 (образец № 3) with the given column fields (income_301, tax_306_307, code_306_307...). */
    fun annual(
        id: String,
        vararg fields: Pair<String, String>,
    ) = CaseItem(id, "sb_45_5", "TYPED", mapOf("payer_eik" to "000000000", "tax_year" to "2026") + fields)

    /** A payment slip (образец № 3а): row 1 and row 2 as amounts, plus [more]. */
    fun slip(
        id: String,
        gross: String,
        expenses: String,
        vararg more: Pair<String, String>,
    ) = CaseItem(id, "smetka_izplateni_sumi", "TYPED", mapOf("gross_amount" to gross, "statutory_expenses" to expenses) + more)

    /** A certificate of the retired type sb_45_4, as confirmed before sb_45_5 existed. */
    fun certificate(
        id: String,
        gross: String,
        withheld: String,
        vararg more: Pair<String, String>,
    ) = CaseItem(id, "sb_45_4", "TYPED", mapOf("gross_total" to gross, "tax_withheld" to withheld) + more)

    fun input(
        answers: Map<String, Any?>,
        items: List<CaseItem> = emptyList(),
        details: Map<String, String?> = emptyMap(),
    ) = CaseInput(answers = answers, items = items, details = details)

    /** An employee with one employer and the given answers on top of the defaults. */
    fun employee(
        taxable: String,
        withheld: String,
        extra: Map<String, Any?> = emptyMap(),
        details: Map<String, String?> = emptyMap(),
    ): CaseInput =
        input(
            answers(listOf("employed"), "E1" to "1", *extra.toList().toTypedArray()),
            listOf(employer("e1", taxable, withheld)),
            details,
        )

    fun Computation.codes(): List<String> = issues.map { it.code }

    fun Computation.issue(code: String): Issue? = issues.firstOrNull { it.code == code }
}
