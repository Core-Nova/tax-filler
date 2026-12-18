package bg.taxfiller.filing.client

import bg.taxfiller.contracts.taxengine.GetDeadlinesApi
import bg.taxfiller.filing.model.DeadlineSource
import bg.taxfiller.filing.model.DeadlineUnavailableException
import bg.taxfiller.filing.model.ServiceTokenSource
import bg.taxfiller.security.service.ClientCredentialsTokens
import bg.taxfiller.security.service.ServiceTokenUnavailableException
import org.springframework.http.converter.HttpMessageNotReadableException
import org.springframework.web.client.HttpClientErrorException
import org.springframework.web.client.RestClientException
import java.time.LocalDate

/**
 * [DeadlineSource] over tax-engine's `GET /v1/{country}/{year}/deadlines` (the generated [GetDeadlinesApi], F02): the date
 * of the rule [ruleKey] for the period of the year (the annual return). A 404 (no pack for the year) is no deadline;
 * anything else that fails, an answer not of the contract's shape included, is [DeadlineUnavailableException]. Rule pack
 * data only: no user data is sent or read.
 */
class TaxEngineDeadlineSource(
    private val engine: GetDeadlinesApi,
    private val tokens: ServiceTokenSource,
    private val ruleKey: String,
    /** The jurisdiction's country in the engine path (CY05, `taxfiller.filing.country`). */
    private val country: String,
) : DeadlineSource {
    override fun filingDeadline(taxYear: Int): LocalDate? {
        val answer =
            try {
                engine.getDeadlines(country, taxYear, tokens.token())
            } catch (_: HttpClientErrorException.NotFound) {
                return null
            } catch (e: RestClientException) {
                val unreadable = e.cause is HttpMessageNotReadableException
                throw DeadlineUnavailableException(if (unreadable) "engine_unreadable" else "engine_${e.javaClass.simpleName}")
            }
        return answer.deadlines.firstOrNull { it.ruleKey == ruleKey && it.period == taxYear.toString() }?.due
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
