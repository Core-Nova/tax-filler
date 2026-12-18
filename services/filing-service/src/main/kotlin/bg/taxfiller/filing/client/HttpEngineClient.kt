package bg.taxfiller.filing.client

import bg.taxfiller.filing.model.EngineCaseInput
import bg.taxfiller.filing.model.EngineJurisdiction
import com.fasterxml.jackson.databind.JsonNode
import org.springframework.http.HttpHeaders
import org.springframework.http.MediaType
import org.springframework.web.client.RestClient

/** [EngineClient] over HTTP to tax-engine at [baseUrl], forwarding the caller's bearer token. Wired in config. */
class HttpEngineClient(
    baseUrl: String,
) : EngineClient {
    private val http = RestClient.builder().baseUrl(baseUrl).build()

    override fun next(
        jurisdiction: EngineJurisdiction,
        answers: Map<String, Any?>,
        bearerToken: String,
        at: String?,
        view: String?,
    ): JsonNode =
        http
            .post()
            .uri("/v1/{country}/{year}/interview/next", jurisdiction.country, jurisdiction.taxYear)
            .header(HttpHeaders.AUTHORIZATION, "Bearer $bearerToken")
            .contentType(MediaType.APPLICATION_JSON)
            .body(mapOf<String, Any?>("answers" to answers) + listOfNotNull(at?.let { "at" to it }, view?.let { "view" to it }))
            .retrieve()
            .body(JsonNode::class.java)!!

    override fun validate(
        jurisdiction: EngineJurisdiction,
        key: String,
        value: Any?,
        bearerToken: String,
    ): String? {
        val res =
            http
                .post()
                .uri("/v1/{country}/{year}/interview/validate", jurisdiction.country, jurisdiction.taxYear)
                .header(HttpHeaders.AUTHORIZATION, "Bearer $bearerToken")
                .contentType(MediaType.APPLICATION_JSON)
                .body(mapOf("key" to key, "value" to value))
                .retrieve()
                .body(JsonNode::class.java)!!
        return if (res["valid"].asBoolean()) null else res["code"]?.asText() ?: "invalid"
    }

    override fun requiredDocuments(
        jurisdiction: EngineJurisdiction,
        answers: Map<String, Any?>,
        bearerToken: String,
    ): JsonNode =
        http
            .post()
            .uri("/v1/{country}/{year}/documents/required", jurisdiction.country, jurisdiction.taxYear)
            .header(HttpHeaders.AUTHORIZATION, "Bearer $bearerToken")
            .contentType(MediaType.APPLICATION_JSON)
            .body(mapOf("answers" to answers))
            .retrieve()
            .body(JsonNode::class.java)!!

    override fun documentFields(
        jurisdiction: EngineJurisdiction,
        docType: String,
        bearerToken: String,
    ): JsonNode? =
        try {
            http
                .get()
                .uri("/v1/{country}/{year}/documents/fields/{docType}", jurisdiction.country, jurisdiction.taxYear, docType)
                .header(HttpHeaders.AUTHORIZATION, "Bearer $bearerToken")
                .retrieve()
                .body(JsonNode::class.java)
        } catch (_: org.springframework.web.client.HttpClientErrorException.NotFound) {
            null
        }

    override fun compute(
        jurisdiction: EngineJurisdiction,
        input: EngineCaseInput,
        bearerToken: String,
    ): JsonNode = post("/v1/{country}/{year}/compute", jurisdiction, input, bearerToken)

    override fun missing(
        jurisdiction: EngineJurisdiction,
        input: EngineCaseInput,
        bearerToken: String,
    ): JsonNode = post("/v1/{country}/{year}/missing", jurisdiction, input, bearerToken)

    private fun post(
        uri: String,
        jurisdiction: EngineJurisdiction,
        input: EngineCaseInput,
        bearerToken: String,
    ): JsonNode =
        try {
            http
                .post()
                .uri(uri, jurisdiction.country, jurisdiction.taxYear)
                .header(HttpHeaders.AUTHORIZATION, "Bearer $bearerToken")
                .contentType(MediaType.APPLICATION_JSON)
                .body(input)
                .retrieve()
                .body(JsonNode::class.java)!!
        } catch (e: org.springframework.web.client.RestClientException) {
            throw EngineUnavailableException(e)
        }
}
