package bg.taxfiller.filing.client

import bg.taxfiller.filing.model.DeadlineSource
import bg.taxfiller.filing.model.DeadlineUnavailableException
import bg.taxfiller.filing.model.ServiceTokenSource
import com.fasterxml.jackson.databind.JsonNode
import org.springframework.http.HttpHeaders
import org.springframework.http.MediaType
import org.springframework.util.LinkedMultiValueMap
import org.springframework.web.client.HttpClientErrorException
import org.springframework.web.client.RestClient
import org.springframework.web.client.RestClientException
import java.time.Clock
import java.time.Duration
import java.time.Instant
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

/** OAuth client credentials for filing-service, kept in memory until 30 seconds before they expire. */
class ClientCredentialsTokenSource(
    private val http: RestClient,
    private val clientId: String,
    private val clientSecret: String,
    private val scope: String,
    private val clock: Clock,
) : ServiceTokenSource {
    private class Cached(
        val token: String,
        val staleAt: Instant,
    )

    @Volatile private var cached: Cached? = null

    @Synchronized
    override fun token(): String {
        val current = cached?.takeIf { clock.instant() < it.staleAt } ?: fetch().also { cached = it }
        return current.token
    }

    private fun fetch(): Cached {
        val form = LinkedMultiValueMap<String, String>().apply { add("grant_type", "client_credentials") }
        if (scope.isNotBlank()) form.add("scope", scope)
        val node =
            try {
                http
                    .post()
                    .headers { it.setBasicAuth(clientId, clientSecret, Charsets.UTF_8) }
                    .contentType(MediaType.APPLICATION_FORM_URLENCODED)
                    .body(form)
                    .retrieve()
                    .body(JsonNode::class.java)
            } catch (e: RestClientException) {
                throw DeadlineUnavailableException("token_${e.javaClass.simpleName}")
            }
        val token = node?.path("access_token")?.textValue()
        if (token.isNullOrBlank()) throw DeadlineUnavailableException("token_unreadable")
        return Cached(token, clock.instant().plus(Duration.ofSeconds(node.path("expires_in").asLong(0))).minus(MARGIN))
    }

    private companion object {
        val MARGIN: Duration = Duration.ofSeconds(30)
    }
}

/** Used when no client is configured: the deadline is unavailable, so no deadline reminder goes out. */
class NoServiceToken : ServiceTokenSource {
    override fun token(): String = throw DeadlineUnavailableException("no_service_client")
}
