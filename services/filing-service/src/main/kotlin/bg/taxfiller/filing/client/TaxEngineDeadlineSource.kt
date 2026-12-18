package bg.taxfiller.filing.client

import bg.taxfiller.filing.model.DeadlineSource
import bg.taxfiller.filing.model.DeadlineUnavailableException
import bg.taxfiller.filing.model.ServiceTokenSource
import bg.taxfiller.security.service.ClientCredentialsTokens
import bg.taxfiller.security.service.ServiceTokenUnavailableException
import com.fasterxml.jackson.databind.JsonNode
import org.springframework.http.HttpHeaders
import org.springframework.web.client.HttpClientErrorException
import org.springframework.web.client.RestClient
import org.springframework.web.client.RestClientException
import java.time.LocalDate
import java.time.format.DateTimeParseException

/**
 * [DeadlineSource] over tax-engine's `GET /v1/{country}/{year}/deadlines`: the date of the rule [ruleKey] for the period of the year
 * (the annual return). A 404 (no pack for the year) is no deadline; anything else that fails is
 * [DeadlineUnavailableException]. Rule pack data only: no user data is sent or read.
 */
class TaxEngineDeadlineSource(
    private val http: RestClient,
    private val tokens: ServiceTokenSource,
    private val ruleKey: String,
    /** The jurisdiction's country in the engine path (CY05, `taxfiller.filing.country`). */
    private val country: String,
) : DeadlineSource {
    override fun filingDeadline(taxYear: Int): LocalDate? {
        val body =
            try {
                http
                    .get()
                    .uri("/v1/{country}/{year}/deadlines", country, taxYear)
                    .header(HttpHeaders.AUTHORIZATION, "Bearer ${tokens.token()}")
                    .retrieve()
                    .body(JsonNode::class.java)
            } catch (_: HttpClientErrorException.NotFound) {
                return null
            } catch (e: RestClientException) {
                throw DeadlineUnavailableException("engine_${e.javaClass.simpleName}")
            }
        val row =
            body?.path("deadlines")?.firstOrNull {
                it.path("ruleKey").asText("") == ruleKey && it.path("period").asText("") == taxYear.toString()
            } ?: return null
        return try {
            LocalDate.parse(row.path("due").asText(""))
        } catch (_: DateTimeParseException) {
            throw DeadlineUnavailableException("engine_unreadable")
        }
    }
}

/**
 * filing-service's machine token for tax-engine: libs/security's [ClientCredentialsTokens] (cached, refreshed, `aud`
 * tax-engine through the scope `deadlines:read`, P06); a token that cannot be had is [DeadlineUnavailableException].
 */
class IdentityServiceTokens(
    private val tokens: ClientCredentialsTokens,
) : ServiceTokenSource {
    override fun token(): String =
        try {
            tokens.token()
        } catch (e: ServiceTokenUnavailableException) {
            throw DeadlineUnavailableException(e.reason)
        }
}

/** Used when no client is configured: the deadline is unavailable, so no deadline reminder goes out. */
class NoServiceToken : ServiceTokenSource {
    override fun token(): String = throw DeadlineUnavailableException("no_service_client")
}
