package bg.taxfiller.submission.client

import bg.taxfiller.contracts.filing.GetCaseApi
import bg.taxfiller.contracts.filing.GetChildrenDeclarationApi
import bg.taxfiller.contracts.filing.GetComputationApi
import bg.taxfiller.contracts.filing.GetDetailsApi
import bg.taxfiller.contracts.filing.GetDetailsQuery
import bg.taxfiller.contracts.filing.GetMissingApi
import bg.taxfiller.submission.model.FilingCase
import bg.taxfiller.submission.model.FilingComputation
import com.fasterxml.jackson.annotation.JsonInclude
import com.fasterxml.jackson.core.type.TypeReference
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.SerializationFeature
import com.fasterxml.jackson.databind.json.JsonMapper
import org.springframework.web.client.HttpClientErrorException
import org.springframework.web.client.RestClientException
import java.util.UUID

/**
 * [FilingClient] over the generated filing-service client (F02), the person's token forwarded. 404 is
 * [FilingCaseNotFoundException], 409 [FilingConflictException] with the problem's `code` only; any other status, no
 * answer and an answer that is not of the contract's shape are [FilingUnavailableException].
 */
class HttpFilingClient(
    private val cases: GetCaseApi,
    private val missing: GetMissingApi,
    private val computations: GetComputationApi,
    private val details: GetDetailsApi,
    private val children: GetChildrenDeclarationApi,
) : FilingClient {
    override fun case(
        caseId: UUID,
        bearerToken: String,
    ): FilingCase {
        val body = call { cases.getCase(caseId, bearerToken) }
        return FilingCase(
            id = body.id,
            taxYear = body.taxYear,
            currency = body.currency,
            status = body.status,
            version = body.version,
            taxpayerId = body.taxpayerId,
            corrective = body.kind == "corrective",
        )
    }

    override fun missingCount(
        caseId: UUID,
        bearerToken: String,
    ): Int = call { missing.getMissing(caseId, bearerToken) }.missing.size

    override fun computation(
        caseId: UUID,
        bearerToken: String,
    ): FilingComputation {
        val body = call { computations.getComputation(caseId, bearerToken) }
        return FilingComputation(
            caseVersion = body.caseVersion,
            rulePackVersion = body.rulePackVersion,
            computedAt = body.computedAt.toString(),
            computation = MAPPER.valueToTree<JsonNode>(body.computation),
        )
    }

    override fun childrenDetails(
        caseId: UUID,
        bearerToken: String,
    ): Map<String, Any?> = asMap(call { children.getChildrenDeclaration(caseId, bearerToken) })

    override fun caseDetails(
        caseId: UUID,
        bearerToken: String,
    ): Map<String, Any?> =
        asMap(
            call {
                try {
                    // only the owner in person may read the whole number; anyone else gets the masked read
                    details.getDetails(caseId, GetDetailsQuery(reveal = "egn"), bearerToken)
                } catch (_: HttpClientErrorException.Forbidden) {
                    details.getDetails(caseId, GetDetailsQuery(), bearerToken)
                }
            },
        )

    /** The answer as plain maps and lists, for the form printer (absent and null fields left out). */
    private fun asMap(answer: Any): Map<String, Any?> = MAPPER.convertValue(answer, MAP_TYPE)

    private fun <T> call(request: () -> T): T =
        try {
            request()
        } catch (e: HttpClientErrorException) {
            throw when (e.statusCode.value()) {
                STATUS_NOT_FOUND -> FilingCaseNotFoundException()
                STATUS_CONFLICT -> FilingConflictException(code(e.responseBodyAsByteArray))
                else -> FilingUnavailableException(e)
            }
        } catch (e: RestClientException) {
            throw FilingUnavailableException(e)
        }

    /** The stable `code` of a problem body; nothing else of the body is kept. */
    private fun code(bytes: ByteArray): String = runCatching { MAPPER.readTree(bytes)["code"]?.asText() }.getOrNull() ?: "conflict"

    private companion object {
        const val STATUS_NOT_FOUND = 404
        const val STATUS_CONFLICT = 409
        val MAPPER: ObjectMapper =
            JsonMapper
                .builder()
                .findAndAddModules()
                .disable(SerializationFeature.WRITE_DATES_AS_TIMESTAMPS)
                .defaultPropertyInclusion(JsonInclude.Value.construct(JsonInclude.Include.NON_NULL, JsonInclude.Include.NON_NULL))
                .build()
        val MAP_TYPE = object : TypeReference<Map<String, Any?>>() {}
    }
}
