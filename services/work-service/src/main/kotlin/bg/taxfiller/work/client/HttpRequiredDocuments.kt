package bg.taxfiller.work.client

import bg.taxfiller.security.service.ClientCredentialsTokens
import bg.taxfiller.security.service.ServiceTokenUnavailableException
import bg.taxfiller.work.dto.FilingRequiredDocument
import bg.taxfiller.work.dto.FilingRequiredDocuments
import bg.taxfiller.work.model.RequiredDocumentsSource
import bg.taxfiller.work.model.RequiredDocumentsUnavailableException
import bg.taxfiller.work.model.RequiredLine
import org.springframework.http.HttpHeaders
import org.springframework.web.client.HttpClientErrorException
import org.springframework.web.client.RestClient
import org.springframework.web.client.RestClientException
import java.util.UUID

/**
 * [RequiredDocumentsSource] over filing-service's `GET /v1/cases/{id}/documents/required` (service call
 * `work-filing-required-documents`) with work-service's own machine token (scope `documents:required`, `aud`
 * filing-service, P06): filing answers it for a firm client's case only. A token that cannot be had ([tokens] null when
 * no client is configured), a refusal, an outage or an answer not of the expected shape is
 * [RequiredDocumentsUnavailableException]: the sync keeps its trigger and tries again. A refused token (401) is
 * forgotten, so the next try fetches a new one. Nothing of the answer is logged.
 */
class HttpRequiredDocuments(
    private val http: RestClient,
    private val tokens: ClientCredentialsTokens?,
) : RequiredDocumentsSource {
    override fun required(caseId: UUID): List<RequiredLine> {
        val client = tokens ?: throw RequiredDocumentsUnavailableException("no_service_client")
        val token =
            try {
                client.token()
            } catch (e: ServiceTokenUnavailableException) {
                throw RequiredDocumentsUnavailableException(e.reason, e)
            }
        val answer =
            try {
                http
                    .get()
                    .uri("/v1/cases/{id}/documents/required", caseId)
                    .header(HttpHeaders.AUTHORIZATION, "Bearer $token")
                    .retrieve()
                    .body(FilingRequiredDocuments::class.java)
            } catch (e: HttpClientErrorException.Unauthorized) {
                client.discard(token)
                throw RequiredDocumentsUnavailableException("filing_http_${e.statusCode.value()}", e)
            } catch (e: RestClientException) {
                throw RequiredDocumentsUnavailableException("filing_${e.javaClass.simpleName}", e)
            }
        return answer?.documents.orEmpty().mapNotNull(::lineOf)
    }

    private fun lineOf(document: FilingRequiredDocument): RequiredLine? {
        val docType = document.docType?.takeIf { it.isNotBlank() } ?: return null
        return RequiredLine(
            docType = docType,
            required = document.required ?: false,
            count = document.count,
            title = document.title.orEmpty(),
            why = document.why,
            where = document.where,
            availableFrom = document.availableFrom,
            portalKind = document.portalKind,
        )
    }
}
