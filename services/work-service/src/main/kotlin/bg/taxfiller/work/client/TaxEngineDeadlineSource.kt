package bg.taxfiller.work.client

import bg.taxfiller.work.model.DeadlineSource
import bg.taxfiller.work.model.DeadlinesUnavailableException
import bg.taxfiller.work.model.RuleDeadline
import bg.taxfiller.work.model.RulePenalty
import com.fasterxml.jackson.databind.JsonNode
import org.springframework.http.HttpHeaders
import org.springframework.web.client.HttpClientErrorException
import org.springframework.web.client.RestClient
import org.springframework.web.client.RestClientException
import java.time.LocalDate
import java.time.format.DateTimeParseException

/**
 * [DeadlineSource] over tax-engine's `GET /v1/{country}/{year}/deadlines`: the `deadlines.yaml` of the rule pack (AX11),
 * read as `{deadlines: [{ruleKey, serviceKeys, period, due}]}` (its other fields are not used here). A 404 (no year, no section) is no
 * deadlines; any other failure is 503 `engine_unavailable`. A row it cannot read is left out. The caller's token is
 * forwarded. [country] is the firm product's jurisdiction (`taxfiller.work.country`, CY05).
 */
class TaxEngineDeadlineSource(
    engineUrl: String,
    private val country: String,
) : DeadlineSource {
    private val http = RestClient.builder().baseUrl(engineUrl).build()

    override fun deadlines(
        year: Int,
        bearerToken: String?,
    ): List<RuleDeadline> {
        val body =
            try {
                http
                    .get()
                    .uri("/v1/{country}/{year}/deadlines", country, year)
                    .headers { headers -> bearerToken?.let { headers.set(HttpHeaders.AUTHORIZATION, "Bearer $it") } }
                    .retrieve()
                    .body(JsonNode::class.java)
            } catch (_: HttpClientErrorException.NotFound) {
                return emptyList()
            } catch (_: RestClientException) {
                throw DeadlinesUnavailableException()
            }
        val currency = body?.path("currency")?.asText("").orEmpty()
        val penalties =
            body
                ?.path("penalties")
                ?.mapNotNull { penaltyOf(it, currency) }
                .orEmpty()
                .associateBy { it.key }
        return body?.path(DEADLINES)?.mapNotNull { deadlineOf(it, penalties) }.orEmpty()
    }

    private fun penaltyOf(
        node: JsonNode,
        currency: String,
    ): RulePenalty? {
        val key = node.path("key").asText("").ifBlank { return null }
        val max =
            node
                .path("max")
                .takeIf { it.isTextual }
                ?.asText()
                ?.toBigDecimalOrNull()
        return RulePenalty(key, node.path("legalRef").asText(""), max, currency, node.path("verify").asBoolean(true))
    }

    private fun deadlineOf(
        node: JsonNode,
        penalties: Map<String, RulePenalty>,
    ): RuleDeadline? {
        val ruleKey = node.path(RULE_KEY).asText("").ifBlank { return null }
        val due =
            try {
                LocalDate.parse(node.path(DUE).asText(""))
            } catch (_: DateTimeParseException) {
                return null
            }
        val services = node.path(SERVICE_KEYS).mapNotNull { it.asText(null) }.toSet()
        return RuleDeadline(ruleKey, services, node.path(PERIOD).asText(null), due, penalties[node.path("penalty").asText("")])
    }

    private companion object {
        const val DEADLINES = "deadlines"
        const val RULE_KEY = "ruleKey"
        const val SERVICE_KEYS = "serviceKeys"
        const val PERIOD = "period"
        const val DUE = "due"
    }
}
