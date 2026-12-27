package bg.taxfiller.accounting.client

import bg.taxfiller.accounting.mapper.payroll.PayrollRequestMapper
import bg.taxfiller.accounting.mapper.payroll.PayrollResultMapper
import bg.taxfiller.accounting.model.payroll.CivilRequest
import bg.taxfiller.accounting.model.payroll.ComputedCivil
import bg.taxfiller.accounting.model.payroll.ComputedDeclarations
import bg.taxfiller.accounting.model.payroll.ComputedPay
import bg.taxfiller.accounting.model.payroll.DeclarationsRequest
import bg.taxfiller.accounting.model.payroll.PayRequest
import bg.taxfiller.accounting.model.payroll.PayrollEngine
import bg.taxfiller.accounting.model.payroll.WorkCalendar
import bg.taxfiller.contracts.taxengine.BuildPayrollDeclarationsApi
import bg.taxfiller.contracts.taxengine.ComputeCivilContractApi
import bg.taxfiller.contracts.taxengine.ComputePayrollApi
import bg.taxfiller.contracts.taxengine.GetPayrollLayoutApi

/** tax-engine's payroll operations as the generated client offers them (call map `accounting-payroll-rules`). */
data class PayrollOperations(
    val layout: GetPayrollLayoutApi,
    val pay: ComputePayrollApi,
    val civil: ComputeCivilContractApi,
    val declarations: BuildPayrollDeclarationsApi,
)

/** [PayrollEngine] over tax-engine (`/v1/{country}/{year}/payroll/...`); refusals and failures as [EngineCalls] says. */
class HttpPayrollEngine(
    private val operations: PayrollOperations,
    private val calls: EngineCalls,
    private val country: String,
) : PayrollEngine {
    override fun calendar(year: Int): WorkCalendar =
        calls.call("payroll_layout") { token -> PayrollResultMapper.calendar(operations.layout.getPayrollLayout(country, year, token)) }

    override fun compute(request: PayRequest): ComputedPay =
        calls.call("payroll_compute") { token ->
            PayrollResultMapper.pay(operations.pay.computePayroll(country, request.month.year, PayrollRequestMapper.pay(request), token))
        }

    override fun computeCivil(request: CivilRequest): ComputedCivil =
        calls.call("payroll_civil") { token ->
            val input = PayrollRequestMapper.civil(request)
            PayrollResultMapper.civil(operations.civil.computeCivilContract(country, request.month.year, input, token))
        }

    override fun declarations(request: DeclarationsRequest): ComputedDeclarations =
        calls.call("payroll_declarations") { token ->
            val input = PayrollRequestMapper.declarations(request)
            PayrollResultMapper.declarations(operations.declarations.buildPayrollDeclarations(country, request.month.year, input, token))
        }
}
