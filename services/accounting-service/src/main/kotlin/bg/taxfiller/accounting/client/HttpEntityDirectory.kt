package bg.taxfiller.accounting.client

import bg.taxfiller.accounting.model.BearerTokenSource
import bg.taxfiller.accounting.model.EntityDirectory
import bg.taxfiller.accounting.model.EntityFacts
import bg.taxfiller.accounting.model.PracticeUnavailableException
import bg.taxfiller.contracts.practice.GetEntityApi
import org.springframework.http.HttpStatus
import org.springframework.web.client.HttpClientErrorException
import org.springframework.web.client.RestClientException
import java.util.UUID

/**
 * [EntityDirectory] over practice-service's `GET /v1/entities/{id}` (the generated [GetEntityApi], call map
 * `accounting-entities`) with the caller's token, so practice decides who may read the entity. 403 and 404 are "no
 * such entity"; anything else that is not an answer is [PracticeUnavailableException]. Names are never logged.
 */
class HttpEntityDirectory(
    private val practice: GetEntityApi,
    private val tokens: BearerTokenSource,
) : EntityDirectory {
    override fun find(entityId: UUID): EntityFacts? {
        val token = tokens.current() ?: throw PracticeUnavailableException()
        return try {
            val entity = practice.getEntity(entityId, token)
            EntityFacts(entity.id, entity.data.clientId, entity.data.name, entity.data.registerId)
        } catch (e: HttpClientErrorException) {
            if (e.statusCode == HttpStatus.NOT_FOUND || e.statusCode == HttpStatus.FORBIDDEN) return null
            throw PracticeUnavailableException(e)
        } catch (e: RestClientException) {
            throw PracticeUnavailableException(e)
        }
    }
}
