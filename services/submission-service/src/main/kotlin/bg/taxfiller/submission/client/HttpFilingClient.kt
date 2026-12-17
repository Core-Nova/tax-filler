package bg.taxfiller.submission.client

import bg.taxfiller.submission.model.FilingCase
import bg.taxfiller.submission.model.FilingComputation
import com.fasterxml.jackson.core.type.TypeReference
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.http.HttpHeaders
import org.springframework.web.client.RestClient
import org.springframework.web.client.RestClientException
import java.io.IOException
import java.util.UUID

class HttpFilingClient(
    private val http: RestClient,
) : FilingClient {
    override fun case(
        caseId: UUID,
        bearerToken: String,
    ): FilingCase {
        val body = get("/v1/cases/{id}", caseId, bearerToken)
        return FilingCase(
            id = UUID.fromString(body.field("id").asText()),
            taxYear = body.field("taxYear").asInt(),
            currency = body.field("currency").asText(),
            status = body.field("status").asText(),
            version = body.field("version").asInt(),
            taxpayerId = body.get("taxpayerId")?.takeIf { it.isTextual }?.let { runCatching { UUID.fromString(it.asText()) }.getOrNull() },
            corrective = body.get("kind")?.asText() == "corrective",
        )
    }

    override fun missingCount(
        caseId: UUID,
        bearerToken: String,
    ): Int = get("/v1/cases/{id}/missing", caseId, bearerToken).field("missing").size()

    override fun computation(
        caseId: UUID,
        bearerToken: String,
    ): FilingComputation {
        val body = get("/v1/cases/{id}/computation", caseId, bearerToken)
        return FilingComputation(
            caseVersion = body.field("caseVersion").asInt(),
            rulePackVersion = body.field("rulePackVersion").asText(),
            computedAt = body.field("computedAt").asText(),
            computation = body.field("computation"),
        )
    }

    override fun childrenDetails(
        caseId: UUID,
        bearerToken: String,
    ): Map<String, Any?> = asMap(get("/v1/cases/{id}/details/children", caseId, bearerToken))

    override fun caseDetails(
        caseId: UUID,
        bearerToken: String,
    ): Map<String, Any?> {
        val whole = exchange("/v1/cases/{id}/details?reveal=egn", caseId, bearerToken)
        // only the owner in person may read the whole number; anyone else gets the masked read
        val answer = if (whole.status == STATUS_FORBIDDEN) exchange("/v1/cases/{id}/details", caseId, bearerToken) else whole
        return asMap(read(answer.status, answer.bytes))
    }

    /** A JSON object as plain maps and lists, for the form printer; anything else is not an answer. */
    private fun asMap(body: JsonNode): Map<String, Any?> {
        if (!body.isObject) throw FilingUnavailableException()
        return MAPPER.convertValue(body, MAP_TYPE)
    }

    private fun get(
        uri: String,
        caseId: UUID,
        bearerToken: String,
    ): JsonNode {
        val answer = exchange(uri, caseId, bearerToken)
        return read(answer.status, answer.bytes)
    }

    /** One GET with the caller's token: the status and the body bytes, nothing interpreted. */
    private fun exchange(
        uri: String,
        caseId: UUID,
        bearerToken: String,
    ): Answer =
        try {
            http
                .get()
                .uri(uri, caseId)
                .header(HttpHeaders.AUTHORIZATION, "Bearer $bearerToken")
                .exchange { _, response -> Answer(response.statusCode.value(), response.body.readAllBytes()) }!!
        } catch (e: RestClientException) {
            throw FilingUnavailableException(e)
        } catch (e: IOException) {
            throw FilingUnavailableException(e)
        }

    private class Answer(
        val status: Int,
        val bytes: ByteArray,
    )

    private fun read(
        status: Int,
        bytes: ByteArray,
    ): JsonNode =
        when {
            status == STATUS_NOT_FOUND -> throw FilingCaseNotFoundException()
            status == STATUS_CONFLICT -> throw FilingConflictException(code(bytes))
            status !in HTTP_OK -> throw FilingUnavailableException()
            else -> MAPPER.readTree(bytes) ?: throw FilingUnavailableException()
        }

    /** The stable `code` of a problem body; nothing else of the body is kept. */
    private fun code(bytes: ByteArray): String = runCatching { MAPPER.readTree(bytes)["code"]?.asText() }.getOrNull() ?: "conflict"

    private fun JsonNode.field(name: String): JsonNode = this[name]?.takeIf { !it.isNull } ?: throw FilingUnavailableException()

    private companion object {
        const val STATUS_FORBIDDEN = 403
        const val STATUS_NOT_FOUND = 404
        val HTTP_OK = 200..299
        const val STATUS_CONFLICT = 409
        val MAPPER = ObjectMapper()
        val MAP_TYPE = object : TypeReference<Map<String, Any?>>() {}
    }
}
