package bg.taxfiller.accounting.client

import bg.taxfiller.accounting.mapper.vat.VatRequestMapper
import bg.taxfiller.accounting.mapper.vat.VatResultMapper
import bg.taxfiller.accounting.model.AccountingMetrics
import bg.taxfiller.accounting.model.BearerTokenSource
import bg.taxfiller.accounting.model.ReturnBlockedException
import bg.taxfiller.accounting.model.vat.ComputedReturn
import bg.taxfiller.accounting.model.vat.PostingProposal
import bg.taxfiller.accounting.model.vat.PostingRequest
import bg.taxfiller.accounting.model.vat.ReadFiles
import bg.taxfiller.accounting.model.vat.ReturnFiles
import bg.taxfiller.accounting.model.vat.ReturnRequest
import bg.taxfiller.accounting.model.vat.SourceFile
import bg.taxfiller.accounting.model.vat.VatEngine
import bg.taxfiller.contracts.taxengine.BuildVatFilesApi
import bg.taxfiller.contracts.taxengine.ComputeVatReturnApi
import bg.taxfiller.contracts.taxengine.ProposeVatPostingsApi
import bg.taxfiller.contracts.taxengine.ReadVatFilesApi
import bg.taxfiller.contracts.taxengine.VatReadRequest
import bg.taxfiller.contracts.taxengine.VatSourceFile
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper

/** tax-engine's VAT operations as the generated client offers them (call map `accounting-vat-rules`). */
data class VatOperations(
    val compute: ComputeVatReturnApi,
    val files: BuildVatFilesApi,
    val read: ReadVatFilesApi,
    val propose: ProposeVatPostingsApi,
)

/**
 * [VatEngine] over tax-engine (`/v1/{country}/{year}/vat/...`); refusals and failures as [EngineCalls] says.
 */
class HttpVatEngine(
    private val operations: VatOperations,
    tokens: BearerTokenSource,
    private val country: String,
    json: ObjectMapper,
    metrics: AccountingMetrics,
) : VatEngine {
    private val engine = EngineCalls(tokens, json, metrics, ::blocked)

    override fun compute(request: ReturnRequest): ComputedReturn =
        engine.call("compute") { token ->
            VatResultMapper.computed(
                operations.compute.computeVatReturn(country, request.month.year, VatRequestMapper.input(request), token),
            )
        }

    override fun files(request: ReturnRequest): ReturnFiles =
        engine.call("files") { token ->
            VatResultMapper.files(operations.files.buildVatFiles(country, request.month.year, VatRequestMapper.input(request), token))
        }

    override fun read(
        year: Int,
        files: List<SourceFile>,
    ): ReadFiles =
        engine.call("read") { token ->
            val request = VatReadRequest(files.map { VatSourceFile(it.name, it.contentBase64) })
            VatResultMapper.read(operations.read.readVatFiles(country, year, request, token))
        }

    override fun propose(
        year: Int,
        request: PostingRequest,
    ): PostingProposal =
        engine.call("propose") { token ->
            VatResultMapper.proposal(operations.propose.proposeVatPostings(country, year, VatRequestMapper.posting(request), token))
        }

    private companion object {
        const val BLOCKED = "vat_return_blocked"
        const val BLOCKING = "BLOCKS_FILING"

        /** A return with blocking findings has no files: an outcome of the month, not a refusal of the request. */
        fun blocked(
            code: String,
            problem: JsonNode,
        ): ReturnBlockedException? {
            if (code != BLOCKED) return null
            val findings = problem.path("findings").filter { it.path("severity").asText() == BLOCKING }
            return ReturnBlockedException(findings.map { it.path("code").asText() })
        }
    }
}
