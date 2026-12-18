// GENERATED from contracts/openapi/document.yaml and contracts/service-calls.yaml by scripts/contract-clients.mjs.
// Do not edit: change the contract or the call map and run `pnpm contracts:clients`.
package bg.taxfiller.contracts.document

import org.springframework.http.HttpHeaders
import org.springframework.http.MediaType
import org.springframework.web.client.RestClient
import org.springframework.web.client.RestClientException
import java.util.Optional
import java.util.UUID

/**
 * `GET /v1/files/{fileId}/statement` of document-service (`fileStatement`).
 * Call map: billing-bank-statement.
 */
interface FileStatementApi {
    fun fileStatement(
        fileId: UUID,
        bearer: String,
    ): FileStatement
}

/**
 * `POST /v1/internal/firm-files` of document-service (`ingestFirmFile`).
 * Call map: conversation-file-ingest.
 */
interface IngestFirmFileApi {
    fun ingestFirmFile(
        query: IngestFirmFileQuery,
        bearer: String,
    ): FirmFileIngested
}

/** The query parameters of `ingestFirmFile`. */
data class IngestFirmFileQuery(
    val firmId: UUID,
    val clientId: UUID? = null,
    val entityId: UUID? = null,
    val year: Int? = null,
)

/**
 * `POST /v1/internal/firm-files/{fileId}/file` of document-service (`placeIngestedFile`).
 * Call map: conversation-file-place.
 */
interface PlaceIngestedFileApi {
    fun placeIngestedFile(
        fileId: UUID,
        request: PlaceIngestedFile,
        bearer: String,
    ): FirmFileIngested
}

/**
 * document-service's operations that other services call (contracts/service-calls.yaml), over [http] (the
 * RestClient with document-service's base URL). Errors are Spring's RestClientException, as from any RestClient call.
 */
class DocumentRestClient(
    private val http: RestClient,
) : FileStatementApi,
    IngestFirmFileApi,
    PlaceIngestedFileApi {
    override fun fileStatement(
        fileId: UUID,
        bearer: String,
    ): FileStatement =
        http
            .get()
            .uri("/v1/files/{fileId}/statement", fileId)
            .header(HttpHeaders.AUTHORIZATION, "Bearer $bearer")
            .retrieve()
            .body(FileStatement::class.java)
            ?: throw RestClientException("document-service fileStatement: empty answer")

    override fun ingestFirmFile(
        query: IngestFirmFileQuery,
        bearer: String,
    ): FirmFileIngested =
        http
            .post()
            .uri { builder ->
                builder
                    .path("/v1/internal/firm-files")
                    .queryParamIfPresent("firmId", Optional.ofNullable(query.firmId))
                    .queryParamIfPresent("clientId", Optional.ofNullable(query.clientId))
                    .queryParamIfPresent("entityId", Optional.ofNullable(query.entityId))
                    .queryParamIfPresent("year", Optional.ofNullable(query.year))
                    .build()
            }.header(HttpHeaders.AUTHORIZATION, "Bearer $bearer")
            .retrieve()
            .body(FirmFileIngested::class.java)
            ?: throw RestClientException("document-service ingestFirmFile: empty answer")

    override fun placeIngestedFile(
        fileId: UUID,
        request: PlaceIngestedFile,
        bearer: String,
    ): FirmFileIngested =
        http
            .post()
            .uri("/v1/internal/firm-files/{fileId}/file", fileId)
            .header(HttpHeaders.AUTHORIZATION, "Bearer $bearer")
            .contentType(MediaType.APPLICATION_JSON)
            .body(request)
            .retrieve()
            .body(FirmFileIngested::class.java)
            ?: throw RestClientException("document-service placeIngestedFile: empty answer")
}
