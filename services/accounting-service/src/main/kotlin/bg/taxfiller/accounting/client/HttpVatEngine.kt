package bg.taxfiller.accounting.client

import bg.taxfiller.accounting.mapper.vat.VatRequestMapper
import bg.taxfiller.accounting.mapper.vat.VatResultMapper
import bg.taxfiller.accounting.model.AccountingMetrics
import bg.taxfiller.accounting.model.BearerTokenSource
import bg.taxfiller.accounting.model.EngineRefusedException
import bg.taxfiller.accounting.model.EngineUnavailableException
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
import org.springframework.http.HttpStatus
import org.springframework.web.client.HttpClientErrorException
import org.springframework.web.client.RestClientException
import java.time.format.DateTimeParseException

/** tax-engine's VAT operations as the generated client offers them (call map `accounting-vat-rules`). */
data class VatOperations(
    val compute: ComputeVatReturnApi,
    val files: BuildVatFilesApi,
    val read: ReadVatFilesApi,
    val propose: ProposeVatPostingsApi,
)

/**
 * [VatEngine] over tax-engine (`/v1/{country}/{year}/vat/...`) with the caller's token. A refusal carries tax-engine's
 * own code; no answer in time, or one that is not of the contract's shape, is [EngineUnavailableException]. Nothing of a
 * request or an answer is logged: both hold names and identifiers.
 */
class HttpVatEngine(
    private val operations: VatOperations,
    private val tokens: BearerTokenSource,
    private val country: String,
    private val json: ObjectMapper,
    private val metrics: AccountingMetrics,
) : VatEngine {
    override fun compute(request: ReturnRequest): ComputedReturn =
        call("compute") { token ->
            VatResultMapper.computed(
                operations.compute.computeVatReturn(country, request.month.year, VatRequestMapper.input(request), token),
            )
        }

    override fun files(request: ReturnRequest): ReturnFiles =
        call("files") { token ->
            VatResultMapper.files(operations.files.buildVatFiles(country, request.month.year, VatRequestMapper.input(request), token))
        }

    override fun read(
        year: Int,
        files: List<SourceFile>,
    ): ReadFiles =
        call("read") { token ->
            val request = VatReadRequest(files.map { VatSourceFile(it.name, it.contentBase64) })
            VatResultMapper.read(operations.read.readVatFiles(country, year, request, token))
        }

    override fun propose(
        year: Int,
        request: PostingRequest,
    ): PostingProposal =
        call("propose") { token ->
            VatResultMapper.proposal(operations.propose.proposeVatPostings(country, year, VatRequestMapper.posting(request), token))
        }

    private fun <T> call(
        operation: String,
        ask: (String) -> T,
    ): T {
        val token = tokens.current() ?: throw EngineUnavailableException()
        return try {
            ask(token).also { metrics.engineCall(operation, "ok") }
        } catch (e: HttpClientErrorException) {
            throw refused(operation, e)
        } catch (e: RestClientException) {
            throw unavailable(operation, e)
        } catch (e: IllegalArgumentException) {
            throw unavailable(operation, e)
        } catch (e: DateTimeParseException) {
            throw unavailable(operation, e)
        }
    }

    private fun unavailable(
        operation: String,
        cause: Exception,
    ): EngineUnavailableException {
        metrics.engineCall(operation, "unavailable")
        return EngineUnavailableException(cause)
    }

    /** A 4xx: blocked findings, a refused request with its code, or (no code, 401, 403) a set-up that is wrong. */
    private fun refused(
        operation: String,
        e: HttpClientErrorException,
    ): RuntimeException {
        val problem = runCatching { json.readTree(e.responseBodyAsByteArray) }.getOrNull()
        val code = problem?.path("code")?.asText().orEmpty()
        if (code == BLOCKED) {
            metrics.engineCall(operation, "blocked")
            return ReturnBlockedException(blocking(problem!!))
        }
        if (e.statusCode in NOT_A_REFUSAL || !CODE.matches(code)) return unavailable(operation, e)
        metrics.engineCall(operation, "refused")
        return EngineRefusedException(code)
    }

    private fun blocking(problem: JsonNode): List<String> =
        problem
            .path("findings")
            .filter { it.path("severity").asText() == BLOCKING }
            .map { it.path("code").asText() }

    private companion object {
        const val BLOCKED = "vat_return_blocked"
        const val BLOCKING = "BLOCKS_FILING"
        val CODE = Regex("^[a-z][a-z0-9_]{1,60}$")
        val NOT_A_REFUSAL = setOf(HttpStatus.UNAUTHORIZED, HttpStatus.FORBIDDEN, HttpStatus.REQUEST_TIMEOUT, HttpStatus.TOO_MANY_REQUESTS)
    }
}
