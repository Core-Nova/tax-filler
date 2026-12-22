// GENERATED from contracts/openapi/filing.yaml and contracts/service-calls.yaml by scripts/contract-clients.mjs.
// Do not edit: change the contract or the call map and run `pnpm contracts:clients`.
package bg.taxfiller.contracts.filing

import org.springframework.http.HttpHeaders
import org.springframework.web.client.RestClient
import org.springframework.web.client.RestClientException
import java.util.Optional
import java.util.UUID

/**
 * `GET /v1/cases/{id}` of filing-service (`getCase`).
 * Call map: submission-reads-case.
 */
interface GetCaseApi {
    fun getCase(
        id: UUID,
        bearer: String,
    ): Case
}

/**
 * `GET /v1/cases/{id}/details/children` of filing-service (`getChildrenDeclaration`).
 * Call map: submission-reads-case.
 */
interface GetChildrenDeclarationApi {
    fun getChildrenDeclaration(
        id: UUID,
        bearer: String,
    ): ChildrenDeclaration
}

/**
 * `GET /v1/cases/{id}/computation` of filing-service (`getComputation`).
 * Call map: submission-reads-case.
 */
interface GetComputationApi {
    fun getComputation(
        id: UUID,
        bearer: String,
    ): ComputationResponse
}

/**
 * `GET /v1/cases/{id}/details` of filing-service (`getDetails`).
 * Call map: submission-reads-case.
 */
interface GetDetailsApi {
    fun getDetails(
        id: UUID,
        query: GetDetailsQuery,
        bearer: String,
    ): DetailsResponse
}

/** The query parameters of `getDetails`. */
data class GetDetailsQuery(
    val reveal: String? = null,
)

/**
 * `GET /v1/cases/{id}/missing` of filing-service (`getMissing`).
 * Call map: submission-reads-case.
 */
interface GetMissingApi {
    fun getMissing(
        id: UUID,
        bearer: String,
    ): MissingResponse
}

/**
 * `GET /v1/cases/{id}/documents/required` of filing-service (`requiredDocuments`).
 * Call map: work-filing-required-documents.
 */
interface RequiredDocumentsApi {
    fun requiredDocuments(
        id: UUID,
        bearer: String,
    ): RequiredDocumentsResponse
}

/**
 * filing-service's operations that other services call (contracts/service-calls.yaml), over [http] (the
 * RestClient with filing-service's base URL). Errors are Spring's RestClientException, as from any RestClient call.
 */
class FilingRestClient(
    private val http: RestClient,
) : GetCaseApi,
    GetChildrenDeclarationApi,
    GetComputationApi,
    GetDetailsApi,
    GetMissingApi,
    RequiredDocumentsApi {
    override fun getCase(
        id: UUID,
        bearer: String,
    ): Case =
        http
            .get()
            .uri("/v1/cases/{id}", id)
            .header(HttpHeaders.AUTHORIZATION, "Bearer $bearer")
            .retrieve()
            .body(Case::class.java)
            ?: throw RestClientException("filing-service getCase: empty answer")

    override fun getChildrenDeclaration(
        id: UUID,
        bearer: String,
    ): ChildrenDeclaration =
        http
            .get()
            .uri("/v1/cases/{id}/details/children", id)
            .header(HttpHeaders.AUTHORIZATION, "Bearer $bearer")
            .retrieve()
            .body(ChildrenDeclaration::class.java)
            ?: throw RestClientException("filing-service getChildrenDeclaration: empty answer")

    override fun getComputation(
        id: UUID,
        bearer: String,
    ): ComputationResponse =
        http
            .get()
            .uri("/v1/cases/{id}/computation", id)
            .header(HttpHeaders.AUTHORIZATION, "Bearer $bearer")
            .retrieve()
            .body(ComputationResponse::class.java)
            ?: throw RestClientException("filing-service getComputation: empty answer")

    override fun getDetails(
        id: UUID,
        query: GetDetailsQuery,
        bearer: String,
    ): DetailsResponse =
        http
            .get()
            .uri { builder ->
                builder
                    .path("/v1/cases/{id}/details")
                    .queryParamIfPresent("reveal", Optional.ofNullable(query.reveal))
                    .build(id)
            }.header(HttpHeaders.AUTHORIZATION, "Bearer $bearer")
            .retrieve()
            .body(DetailsResponse::class.java)
            ?: throw RestClientException("filing-service getDetails: empty answer")

    override fun getMissing(
        id: UUID,
        bearer: String,
    ): MissingResponse =
        http
            .get()
            .uri("/v1/cases/{id}/missing", id)
            .header(HttpHeaders.AUTHORIZATION, "Bearer $bearer")
            .retrieve()
            .body(MissingResponse::class.java)
            ?: throw RestClientException("filing-service getMissing: empty answer")

    override fun requiredDocuments(
        id: UUID,
        bearer: String,
    ): RequiredDocumentsResponse =
        http
            .get()
            .uri("/v1/cases/{id}/documents/required", id)
            .header(HttpHeaders.AUTHORIZATION, "Bearer $bearer")
            .retrieve()
            .body(RequiredDocumentsResponse::class.java)
            ?: throw RestClientException("filing-service requiredDocuments: empty answer")
}
