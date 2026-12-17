package bg.taxfiller.filing.client

import bg.taxfiller.filing.EngineUnavailableException
import bg.taxfiller.filing.model.EngineJurisdiction
import bg.taxfiller.filing.model.JurisdictionList
import bg.taxfiller.filing.model.JurisdictionSource
import bg.taxfiller.filing.model.RegisteredJurisdiction
import com.fasterxml.jackson.databind.JsonNode
import org.springframework.http.HttpHeaders
import org.springframework.web.client.RestClient
import org.springframework.web.client.RestClientException

/**
 * [JurisdictionSource] over tax-engine's `GET /v1/jurisdictions` (CY07), called with the caller's token (rule pack data
 * only; nothing of the user is sent). An unreachable engine, an error status or a body without the list is
 * [EngineUnavailableException]; entries with a malformed country, version or currency are left out.
 */
class TaxEngineJurisdictions(
    private val http: RestClient,
) : JurisdictionSource {
    override fun list(
        subject: String,
        bearerToken: String,
    ): JurisdictionList {
        val body =
            try {
                http
                    .get()
                    .uri("/v1/jurisdictions")
                    .header(HttpHeaders.AUTHORIZATION, "Bearer $bearerToken")
                    .retrieve()
                    .body(JsonNode::class.java)
            } catch (e: RestClientException) {
                throw EngineUnavailableException(e)
            }
        val rows = body?.get("jurisdictions")?.takeIf { it.isArray } ?: throw EngineUnavailableException()
        return JurisdictionList(rows.mapNotNull(::entry), body.get("default")?.let(::reference))
    }

    private fun entry(node: JsonNode): RegisteredJurisdiction? {
        val country = node.path("country").asText("")
        val version = node.path("packVersion").asText("")
        val currency = node.path("currency").asText("")
        val year = node.path("taxYear")
        if (!COUNTRY.matches(country) || version.isBlank() || !CURRENCY.matches(currency) || !year.canConvertToInt()) return null
        return RegisteredJurisdiction(country, year.asInt(), version, node.path("status").asText(""), currency)
    }

    private fun reference(node: JsonNode): EngineJurisdiction? {
        val country = node.path("country").asText("")
        val year = node.path("taxYear")
        return if (COUNTRY.matches(country) && year.canConvertToInt()) EngineJurisdiction(country, year.asInt()) else null
    }

    private companion object {
        val COUNTRY = Regex("[A-Z]{2}")
        val CURRENCY = Regex("[A-Z]{3}")
    }
}
