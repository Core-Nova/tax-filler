package bg.taxfiller.jurisdictions.bg.y2026

import bg.taxfiller.jurisdiction.CalculationInput
import bg.taxfiller.jurisdiction.EstimateRequest
import bg.taxfiller.jurisdictions.bg.Money
import bg.taxfiller.jurisdictions.bg.PackFacts
import bg.taxfiller.jurisdictions.bg.ParameterReader
import bg.taxfiller.jurisdictions.bg.ParameterSet
import bg.taxfiller.jurisdictions.bg.form.FormBuilder
import bg.taxfiller.jurisdictions.bg.form.FormModel
import bg.taxfiller.jurisdictions.bg.model.Computation
import bg.taxfiller.jurisdictions.bg.model.Income
import bg.taxfiller.jurisdictions.bg.model.PartI
import bg.taxfiller.jurisdictions.bg.model.Step
import bg.taxfiller.jurisdictions.bg.model.TaxResult
import java.math.BigDecimal

/**
 * The computation of tax year 2026, in the order of contracts/computation/README.md: incomes,
 * total base, reliefs, tax due, credits, result, discount. Every number comes from `parameters.yaml`.
 * The form rows come from the year's form model ([FormBuilder]). Self-insured equalisation (H16) and sales
 * (H18) are computed before the totals; not built yet: income from abroad.
 */
class Calculator2026(
    val parameters: ParameterSet,
    private val pack: PackFacts,
    private val messages: Messages2026,
    private val form: FormModel,
    private val reliefRules: List<ReliefRule> = ReliefRules2026.all(),
) {
    val taxYear = pack.taxYear

    init {
        require(parameters.taxYear == pack.taxYear) { "parameters and pack header are for different tax years" }
        require(parameters.currency == pack.currency) { "parameters and pack header differ in currency" }
    }

    fun calculate(input: CalculationInput): Calculation {
        val run = Run2026(taxYear, input, ParameterReader(parameters), messages)
        ScopeChecks2026.check(run)
        val first = IncomeBuilder2026(run).build()
        val equalised = Equalisation2026(run).apply(first.incomes)
        val built = first.copy(incomes = equalised.incomes, equalisation = equalised.equalisation)
        built.incomes.forEach { run.steps += incomeStep(it) }
        run.steps += equalised.steps
        run.incomeRefs = built.incomes.map { "income:${it.id}" }.ifEmpty { listOf("answer:S1") }
        val totalBase = Money.round(built.incomes.sumOf { it.taxable })
        run.steps +=
            Step(
                "base.total",
                messages.step("base.total"),
                totalBase,
                null,
                built.incomes.map { it.id },
                built.incomes.map { "income:${it.id}" },
            )
        val reliefs = ReliefApplier2026(run, reliefRules).apply(totalBase, built)
        val tax = TaxStep2026(run).compute(built.incomes, reliefs.taxableBase)
        val base = baseComputation(run, built, totalBase, reliefs, tax)
        val formResult = FormBuilder(form).build(base)
        val computation =
            base.copy(
                formRows = formResult.rows,
                appendices = formResult.appendices,
                attachments = formResult.attachments,
                verify = (base.verify + formResult.verify).sorted(),
            )
        return Calculation(computation, run.missing.toList())
    }

    /** The computation before the form is filled from it. */
    private fun baseComputation(
        run: Run2026,
        built: IncomeResult,
        totalBase: BigDecimal,
        reliefs: ReliefResult,
        tax: TaxResult,
    ) = Computation(
        taxYear = taxYear,
        currency = parameters.currency,
        packVersion = pack.version,
        packChecksum = pack.checksum,
        incomes = built.incomes,
        transfers = built.transfers,
        securities = built.securities,
        totalBase = totalBase,
        reliefs = reliefs.reliefs,
        totalReliefs = Money.round(reliefs.total),
        taxableBase = reliefs.taxableBase,
        tax = tax,
        equalisation = built.equalisation,
        partI = PartI(selfInsured = run.eq("F3", "yes")),
        formRows = emptyList(),
        appendices = emptyList(),
        attachments = emptyList(),
        steps = run.steps.toList(),
        issues = run.issues.toList(),
        verify = run.params.provisionalUsed(),
    )

    /** The synthetic case of an anonymous quick estimate: the year's own questions answered from the few numbers given. */
    fun estimateCase(input: EstimateRequest): CalculationInput = EstimateCase2026.build(input)

    /** A fresh reader of the year's parameters, for numbers a service needs (the estimate band). */
    fun parameterReader(): ParameterReader = ParameterReader(parameters)

    private fun incomeStep(income: Income) =
        Step(
            "income.${income.id}",
            messages.stepIncome(income.category.name),
            income.taxable,
            null,
            listOf(income.id),
            income.refs,
        )
}
