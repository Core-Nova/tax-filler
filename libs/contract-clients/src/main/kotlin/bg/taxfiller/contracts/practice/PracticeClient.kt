// GENERATED from contracts/openapi/practice.yaml and contracts/service-calls.yaml by scripts/contract-clients.mjs.
// Do not edit: change the contract or the call map and run `pnpm contracts:clients`.
package bg.taxfiller.contracts.practice

import org.springframework.http.HttpHeaders
import org.springframework.http.MediaType
import org.springframework.web.client.RestClient
import org.springframework.web.client.RestClientException
import java.util.Optional
import java.util.UUID

/**
 * `GET /v1/clients/{id}` of practice-service (`getClientGroup`).
 * Call map: billing-client-names, conversation-client-names.
 */
interface GetClientGroupApi {
    fun getClientGroup(
        id: UUID,
        bearer: String,
    ): ClientGroup
}

/**
 * `GET /v1/engagements/{id}` of practice-service (`getEngagement`).
 * Call map: billing-engagement-fees.
 */
interface GetEngagementApi {
    fun getEngagement(
        id: UUID,
        bearer: String,
    ): Engagement
}

/**
 * `GET /v1/entities/{id}` of practice-service (`getEntity`).
 * Call map: billing-client-names, accounting-entities, conversation-client-names.
 */
interface GetEntityApi {
    fun getEntity(
        id: UUID,
        bearer: String,
    ): Entity
}

/**
 * `GET /v1/internal/entities/{id}/filing-authority` of practice-service (`getFilingAuthorityForService`).
 * Call map: work-practice-filers.
 */
interface GetFilingAuthorityForServiceApi {
    fun getFilingAuthorityForService(
        id: UUID,
        query: GetFilingAuthorityForServiceQuery,
        bearer: String,
    ): FilingAuthority
}

/** The query parameters of `getFilingAuthorityForService`. */
data class GetFilingAuthorityForServiceQuery(
    val firmId: UUID,
    val authority: String? = null,
)

/**
 * `POST /v1/internal/contact-matches` of practice-service (`matchContactsByEmail`).
 * Call map: conversation-contact-matches.
 */
interface MatchContactsByEmailApi {
    fun matchContactsByEmail(
        request: ContactMatchRequest,
        bearer: String,
    ): ContactMatches
}

/**
 * practice-service's operations that other services call (contracts/service-calls.yaml), over [http] (the
 * RestClient with practice-service's base URL). Errors are Spring's RestClientException, as from any RestClient call.
 */
class PracticeRestClient(
    private val http: RestClient,
) : GetClientGroupApi,
    GetEngagementApi,
    GetEntityApi,
    GetFilingAuthorityForServiceApi,
    MatchContactsByEmailApi {
    override fun getClientGroup(
        id: UUID,
        bearer: String,
    ): ClientGroup =
        http
            .get()
            .uri("/v1/clients/{id}", id)
            .header(HttpHeaders.AUTHORIZATION, "Bearer $bearer")
            .retrieve()
            .body(ClientGroup::class.java)
            ?: throw RestClientException("practice-service getClientGroup: empty answer")

    override fun getEngagement(
        id: UUID,
        bearer: String,
    ): Engagement =
        http
            .get()
            .uri("/v1/engagements/{id}", id)
            .header(HttpHeaders.AUTHORIZATION, "Bearer $bearer")
            .retrieve()
            .body(Engagement::class.java)
            ?: throw RestClientException("practice-service getEngagement: empty answer")

    override fun getEntity(
        id: UUID,
        bearer: String,
    ): Entity =
        http
            .get()
            .uri("/v1/entities/{id}", id)
            .header(HttpHeaders.AUTHORIZATION, "Bearer $bearer")
            .retrieve()
            .body(Entity::class.java)
            ?: throw RestClientException("practice-service getEntity: empty answer")

    override fun getFilingAuthorityForService(
        id: UUID,
        query: GetFilingAuthorityForServiceQuery,
        bearer: String,
    ): FilingAuthority =
        http
            .get()
            .uri { builder ->
                builder
                    .path("/v1/internal/entities/{id}/filing-authority")
                    .queryParamIfPresent("firmId", Optional.ofNullable(query.firmId))
                    .queryParamIfPresent("authority", Optional.ofNullable(query.authority))
                    .build(id)
            }.header(HttpHeaders.AUTHORIZATION, "Bearer $bearer")
            .retrieve()
            .body(FilingAuthority::class.java)
            ?: throw RestClientException("practice-service getFilingAuthorityForService: empty answer")

    override fun matchContactsByEmail(
        request: ContactMatchRequest,
        bearer: String,
    ): ContactMatches =
        http
            .post()
            .uri("/v1/internal/contact-matches")
            .header(HttpHeaders.AUTHORIZATION, "Bearer $bearer")
            .contentType(MediaType.APPLICATION_JSON)
            .body(request)
            .retrieve()
            .body(ContactMatches::class.java)
            ?: throw RestClientException("practice-service matchContactsByEmail: empty answer")
}
