// GENERATED from contracts/openapi/tax-engine.yaml and contracts/service-calls.yaml by scripts/contract-clients.mjs.
// Do not edit: change the contract or the call map and run `pnpm contracts:clients`.
package bg.taxfiller.contracts.taxengine

import org.springframework.http.HttpHeaders
import org.springframework.web.client.RestClient
import org.springframework.web.client.RestClientException

/**
 * `GET /v1/{country}/{year}/deadlines` of tax-engine (`getDeadlines`).
 * Call map: filing-reminder-deadlines, filing-correction-windows, work-deadlines.
 */
interface GetDeadlinesApi {
    fun getDeadlines(
        country: String,
        year: Int,
        bearer: String,
    ): Deadlines
}

/**
 * `GET /v1/jurisdictions` of tax-engine (`listJurisdictions`).
 * Call map: filing-jurisdictions.
 */
interface ListJurisdictionsApi {
    fun listJurisdictions(bearer: String): Jurisdictions
}

/**
 * tax-engine's operations that other services call (contracts/service-calls.yaml), over [http] (the
 * RestClient with tax-engine's base URL). Errors are Spring's RestClientException, as from any RestClient call.
 */
class TaxEngineRestClient(
    private val http: RestClient,
) : GetDeadlinesApi,
    ListJurisdictionsApi {
    override fun getDeadlines(
        country: String,
        year: Int,
        bearer: String,
    ): Deadlines =
        http
            .get()
            .uri("/v1/{country}/{year}/deadlines", country, year)
            .header(HttpHeaders.AUTHORIZATION, "Bearer $bearer")
            .retrieve()
            .body(Deadlines::class.java)
            ?: throw RestClientException("tax-engine getDeadlines: empty answer")

    override fun listJurisdictions(bearer: String): Jurisdictions =
        http
            .get()
            .uri("/v1/jurisdictions")
            .header(HttpHeaders.AUTHORIZATION, "Bearer $bearer")
            .retrieve()
            .body(Jurisdictions::class.java)
            ?: throw RestClientException("tax-engine listJurisdictions: empty answer")
}
