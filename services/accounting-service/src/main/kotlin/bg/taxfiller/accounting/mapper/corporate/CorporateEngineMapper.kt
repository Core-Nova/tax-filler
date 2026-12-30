package bg.taxfiller.accounting.mapper.corporate

import bg.taxfiller.accounting.model.corporate.CorporateInputs
import bg.taxfiller.accounting.model.corporate.CorporateResult
import bg.taxfiller.contracts.taxengine.CorporateAdjustment
import bg.taxfiller.contracts.taxengine.CorporateAdvancesMade
import bg.taxfiller.contracts.taxengine.CorporateAsset
import bg.taxfiller.contracts.taxengine.CorporateDepreciation
import bg.taxfiller.contracts.taxengine.CorporateDonation
import bg.taxfiller.contracts.taxengine.CorporateExpenseTaxInput
import bg.taxfiller.contracts.taxengine.CorporateInterest
import bg.taxfiller.contracts.taxengine.CorporateLossInput
import bg.taxfiller.contracts.taxengine.CorporateOpenDifference
import bg.taxfiller.contracts.taxengine.CorporatePersonalUse
import bg.taxfiller.contracts.taxengine.CorporateReturnInput
import bg.taxfiller.contracts.taxengine.CorporateReturnResult
import bg.taxfiller.contracts.taxengine.CorporateSocialExpense
import bg.taxfiller.contracts.taxengine.CorporateStatements
import com.fasterxml.jackson.databind.ObjectMapper
import java.math.BigDecimal

/** A tax year as tax-engine takes it, and its answer as this service keeps it. */
class CorporateEngineMapper(
    private val json: ObjectMapper,
) {
    /** The answer has the shape of [CorporateResult] field by field; an amount that is no decimal is an `IllegalArgumentException`. */
    fun result(answer: CorporateReturnResult): CorporateResult {
        val findings = answer.result.findings.map { it.copy(severity = it.severity.lowercase()) }
        return json.convertValue(answer.copy(result = answer.result.copy(findings = findings)), CorporateResult::class.java)
    }

    fun request(inputs: CorporateInputs): CorporateReturnInput =
        CorporateReturnInput(
            entityKind = inputs.entityKind,
            statements = statements(inputs),
            adjustments = inputs.adjustments.map { CorporateAdjustment(it.code, it.direction, it.amount.text(), it.ref) },
            depreciation = CorporateDepreciation(inputs.accountingDepreciation().text(), assets(inputs)),
            donations = inputs.donations.map { CorporateDonation(it.kind, it.amount.text(), it.ref) },
            interest =
                inputs.interest?.let {
                    CorporateInterest(
                        expense = it.expense.text(),
                        allExpense = it.allExpense?.text(),
                        income = it.income.text(),
                        averageDebt = it.averageDebt?.text(),
                        averageEquity = it.averageEquity?.text(),
                    )
                },
            losses = inputs.losses.map { CorporateLossInput(it.year, it.amount.text(), it.used.text(), it.foreign) },
            openDifferences = inputs.openDifferences.map { CorporateOpenDifference(it.code, it.amount.text()) },
            expenseTax = expenseTax(inputs),
            advances =
                inputs.advances?.let {
                    val percent = it.yearlyInterestPercent?.text()
                    CorporateAdvancesMade(it.kind, it.declared.text(), it.paid.text(), it.voluntary, percent)
                },
            relief = inputs.relief.text(),
        )

    /** A year without statements is never sent: the service asks for them first. */
    private fun statements(inputs: CorporateInputs): CorporateStatements {
        val figures = requireNotNull(inputs.statements) { "statements" }
        return CorporateStatements(
            income = figures.income.text(),
            expenses = figures.expenses.text(),
            netSales = figures.netSales?.text(),
            separateIncome = figures.separateIncome.text(),
            separateExpenses = figures.separateExpenses.text(),
        )
    }

    private fun assets(inputs: CorporateInputs): List<CorporateAsset> =
        inputs.assets.map {
            CorporateAsset(
                ref = it.ref,
                category = it.category,
                taxValue = it.taxValue.text(),
                accumulated = it.accumulated.text(),
                months = it.months,
                percent = it.percent?.text(),
                option = it.option,
                acquiredOn = it.acquiredOn,
                limitedYears = it.limitedYears,
            )
        }

    private fun expenseTax(inputs: CorporateInputs): CorporateExpenseTaxInput? =
        inputs.expenseTax?.let { tax ->
            CorporateExpenseTaxInput(
                representative = tax.representative.text(),
                social = tax.social.map { CorporateSocialExpense(it.kind, it.amount.text(), it.personMonths, it.ref) },
                personalUse =
                    tax.personalUse.map {
                        CorporatePersonalUse(it.kind, it.cost.text(), it.method, it.privateUnits, it.totalUnits, it.ref)
                    },
                publicDebts = tax.publicDebts,
                taxedByCompany = tax.taxedByCompany,
            )
        }

    private fun BigDecimal.text(): String = toPlainString()
}
