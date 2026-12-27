package bg.taxfiller.accounting.client

import bg.taxfiller.accounting.mapper.corporate.CorporateEngineMapper
import bg.taxfiller.accounting.model.corporate.CorporateEngine
import bg.taxfiller.accounting.model.corporate.CorporateInputs
import bg.taxfiller.accounting.model.corporate.CorporateResult
import bg.taxfiller.contracts.taxengine.ComputeCorporateReturnApi

/**
 * [CorporateEngine] over tax-engine (`POST /v1/{country}/{year}/corporate/return/compute`, call map
 * `accounting-corporate-rules`); refusals and failures as [EngineCalls] says.
 */
class HttpCorporateEngine(
    private val operation: ComputeCorporateReturnApi,
    private val calls: EngineCalls,
    private val mapper: CorporateEngineMapper,
    private val country: String,
) : CorporateEngine {
    override fun compute(
        taxYear: Int,
        inputs: CorporateInputs,
    ): CorporateResult =
        calls.call("corporate_return") { token ->
            mapper.result(operation.computeCorporateReturn(country, taxYear, mapper.request(inputs), token))
        }
}
