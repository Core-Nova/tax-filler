package bg.taxfiller.work.client

import bg.taxfiller.contracts.practice.GetFilingAuthorityForServiceApi
import bg.taxfiller.contracts.practice.GetFilingAuthorityForServiceQuery
import bg.taxfiller.security.service.ClientCredentialsTokens
import bg.taxfiller.security.service.ServiceTokenUnavailableException
import bg.taxfiller.work.model.FilerDirectory
import bg.taxfiller.work.model.FilersUnavailableException
import org.springframework.web.client.HttpClientErrorException
import org.springframework.web.client.RestClientException
import java.util.UUID

/**
 * [FilerDirectory] over practice-service's `GET /v1/internal/entities/{id}/filing-authority` (the generated
 * [GetFilingAuthorityForServiceApi], service call `work-practice-filers`) with work-service's own machine token (scope
 * `filers:read`, `aud` practice-service, P06), at the NRA. No token ([tokens] null when no client is configured), a
 * refusal, an outage or an answer not of the contract's shape is [FilersUnavailableException]; a 404 (practice-service
 * holds no such entity for the firm) is nobody. A refused token (401) is forgotten, so the next try fetches a new one. Nothing of the
 * answer is logged.
 */
class HttpFilerDirectory(
    private val practice: GetFilingAuthorityForServiceApi,
    private val tokens: ClientCredentialsTokens?,
) : FilerDirectory {
    @Suppress("SwallowedException") // a 404 is an answer (no such entity, so no filer), not a failure to keep
    override fun filers(
        firmId: UUID,
        entityId: UUID,
    ): Set<String> {
        val client = tokens ?: throw FilersUnavailableException("no_service_client")
        val token =
            try {
                client.token()
            } catch (e: ServiceTokenUnavailableException) {
                throw FilersUnavailableException(e.reason, e)
            }
        val answer =
            try {
                practice.getFilingAuthorityForService(entityId, GetFilingAuthorityForServiceQuery(firmId, NRA), token)
            } catch (_: HttpClientErrorException.NotFound) {
                return emptySet()
            } catch (e: HttpClientErrorException.Unauthorized) {
                client.discard(token)
                throw FilersUnavailableException("practice_http_${e.statusCode.value()}", e)
            } catch (e: RestClientException) {
                throw FilersUnavailableException("practice_${e.javaClass.simpleName}", e)
            }
        return answer.filers
            .map { it.memberId }
            .filter { it.isNotBlank() }
            .toSet()
    }

    private companion object {
        const val NRA = "nra"
    }
}
