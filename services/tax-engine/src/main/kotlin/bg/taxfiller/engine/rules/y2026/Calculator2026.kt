package bg.taxfiller.engine.rules.y2026

import bg.taxfiller.engine.PackKey
import bg.taxfiller.engine.RulePack
import bg.taxfiller.engine.form.FormBuilder
import bg.taxfiller.engine.form.FormModel
import bg.taxfiller.engine.model.CaseInput
import bg.taxfiller.engine.model.Computation
import bg.taxfiller.engine.model.EstimateInput
import bg.taxfiller.engine.model.Income
import bg.taxfiller.engine.model.PartI
import bg.taxfiller.engine.model.Step
import bg.taxfiller.engine.model.TaxResult
import bg.taxfiller.engine.rules.Calculation
import bg.taxfiller.engine.rules.Money
import bg.taxfiller.engine.rules.ParameterReader
import bg.taxfiller.engine.rules.ParameterSet
import bg.taxfiller.engine.rules.TaxYearCalculator
import java.math.BigDecimal

/**
 * The computation of tax year 2026, in the order of contracts/computation/README.md: incomes,
 * total base, reliefs, tax due, credits, result, discount. Every number comes from `parameters.yaml`.
 * The form rows come from the year's form model ([FormBuilder]). Self-insured equalisation (H16) and sales
 * (H18) are computed before the totals; not built yet: income from abroad.
 */
class Calculator2026(
    private val parameters: ParameterSet,
    private val pack: RulePack,
    private val reliefRules: List<ReliefRule> = ReliefRules2026.all(),
    private val form: FormModel = FormModel.load(PackKey.of(pack.taxYear)),
) : TaxYearCalculator {
    override val taxYear = pack.taxYear

    init {
        require(parameters.taxYear == pack.taxYear) { "parameters and questions are for different tax years" }
        require(parameters.currency == pack.currency) { "parameters and questions differ in currency" }
    }

    override fun calculate(input: CaseInput): Calculation {
        val run = Run2026(taxYear, input, ParameterReader(parameters))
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
                Messages2026.step("base.total"),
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

    override fun estimateCase(input: EstimateInput): CaseInput = EstimateCase2026.build(input)

    override fun parameterReader(): ParameterReader = ParameterReader(parameters)

    private fun incomeStep(income: Income) =
        Step(
            "income.${income.id}",
            Messages2026.stepIncome(income.category.name),
            income.taxable,
            null,
            listOf(income.id),
            income.refs,
        )
}
